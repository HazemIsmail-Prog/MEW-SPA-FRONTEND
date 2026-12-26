const DATABASE_NAME = 'mew-attachment-local-queue'
const STORE_NAME = 'files'
const PRELOAD_CHUNK_BYTES = 10 * 1024 * 1024

interface LocalQueueRecord {
  id: string
  correspondenceId: number
  file: Blob
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('Browser storage is not available'))
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Failed to open browser storage'))
  })
}

function runTransaction(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => void,
): Promise<void> {
  return openDatabase().then((database) => new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode)
    transaction.oncomplete = () => {
      database.close()
      resolve()
    }
    transaction.onerror = () => {
      database.close()
      reject(transaction.error ?? new Error('Browser storage operation failed'))
    }
    transaction.onabort = () => {
      database.close()
      reject(transaction.error ?? new Error('Browser storage operation was aborted'))
    }
    operation(transaction.objectStore(STORE_NAME))
  }))
}

/**
 * Stage a selected file in the browser-local queue until its row is ready
 * or dismissed. Entries are never restored after a reload.
 */
export function saveFileToLocalQueue(id: string, correspondenceId: number, file: Blob): Promise<void> {
  const record: LocalQueueRecord = { id, correspondenceId, file }
  return runTransaction('readwrite', (store) => {
    store.put(record)
  })
}

export function deleteFileFromLocalQueue(id: string): Promise<void> {
  return runTransaction('readwrite', (store) => {
    store.delete(id)
  })
}

/**
 * Preload a selected file into browser storage by streaming it in chunks,
 * reporting real read progress (0..1). Returning false from onProgress
 * cancels the preload (the row was dismissed). Chunk records are keyed
 * `${id}:${index}`; the fallback for browsers without Blob.stream keeps
 * the previous single-record behaviour.
 */
export async function preloadFileToLocalQueue(
  id: string,
  correspondenceId: number,
  file: Blob,
  onProgress: (ratio: number) => boolean,
): Promise<void> {
  if (typeof file.stream !== 'function') {
    await saveFileToLocalQueue(id, correspondenceId, file)
    onProgress(1)
    return
  }

  const reader = file.stream().getReader()
  let loadedBytes = 0
  let chunkIndex = 0
  let parts: BlobPart[] = []
  let partsBytes = 0

  const flush = async (): Promise<void> => {
    if (!partsBytes) return
    const chunk = new Blob(parts, { type: file.type })
    parts = []
    partsBytes = 0
    await saveFileToLocalQueue(`${id}:${chunkIndex++}`, correspondenceId, chunk)
  }

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    partsBytes += value.byteLength
    loadedBytes += value.byteLength
    const ratio = file.size > 0 ? loadedBytes / file.size : 1
    if (onProgress(ratio) === false) {
      await reader.cancel()
      throw new Error('Local preload cancelled')
    }
    if (partsBytes >= PRELOAD_CHUNK_BYTES) {
      await flush()
    }
  }

  await flush()
  onProgress(1)
}

/** Delete a staged file and any chunk records belonging to it. */
export async function deleteLocalQueueFiles(id: string): Promise<void> {
  const database = await openDatabase()
  const staleIds = await new Promise<string[]>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).openCursor()
    const ids: string[] = []
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) {
        resolve(ids)
        return
      }
      const record = cursor.value as LocalQueueRecord
      if (record.id === id || record.id.startsWith(`${id}:`)) {
        ids.push(record.id)
      }
      cursor.continue()
    }
    request.onerror = () => reject(request.error ?? new Error('Failed to read browser storage'))
  })
  database.close()

  if (!staleIds.length) return

  await runTransaction('readwrite', (store) => {
    staleIds.forEach((staleId) => store.delete(staleId))
  })
}

/** Load the staged chunks for one file, in chunk order, for resume after reload. */
export async function loadLocalQueueChunks(id: string): Promise<Blob[]> {
  const database = await openDatabase()
  const records = await new Promise<LocalQueueRecord[]>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).getAll()
    request.onsuccess = () => resolve(request.result as LocalQueueRecord[])
    request.onerror = () => reject(request.error ?? new Error('Failed to read browser storage'))
  })
  database.close()

  const exact = records.find((record) => record.id === id)
  if (exact) {
    return [exact.file]
  }

  const chunkIndex = (recordId: string): number => {
    const parsed = Number(recordId.slice(recordId.lastIndexOf(':') + 1))
    return Number.isFinite(parsed) ? parsed : 0
  }

  return records
    .filter((record) => record.id.startsWith(`${id}:`))
    .sort((a, b) => chunkIndex(a.id) - chunkIndex(b.id))
    .map((record) => record.file)
}

/** Remove entries left behind by a previous visit (reload, close, crash). */
export async function clearLocalQueueForCorrespondence(correspondenceId: number): Promise<void> {
  const database = await openDatabase()
  const staleIds = await new Promise<string[]>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).openCursor()
    const ids: string[] = []
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) {
        resolve(ids)
        return
      }
      const record = cursor.value as LocalQueueRecord
      if (record.correspondenceId === correspondenceId) {
        ids.push(record.id)
      }
      cursor.continue()
    }
    request.onerror = () => reject(request.error ?? new Error('Failed to read browser storage'))
  })
  database.close()

  if (!staleIds.length) return

  await runTransaction('readwrite', (store) => {
    staleIds.forEach((id) => store.delete(id))
  })
}
