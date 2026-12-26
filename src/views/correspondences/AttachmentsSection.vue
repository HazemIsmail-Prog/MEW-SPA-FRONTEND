<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Check, Download, Eye, FileUp, Info, Loader2, Pencil, Trash2, Upload, X } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Button from '@/components/ui/button/Button.vue'
import Input from '@/components/ui/input/Input.vue'
import { api, apiUrl, errorMessage, readXsrfToken } from '@/lib/api'
import {
  ALLOWED_ATTACHMENT_EXTENSIONS,
  attachmentExtension,
  cancelAttachmentUpload,
  descriptionFromFilename,
  formatBytes,
  isInlineableExtension,
  validateAttachmentFile,
} from '@/lib/attachments'
import {
  deleteLocalQueueFiles,
  loadLocalQueueChunks,
  preloadFileToLocalQueue,
} from '@/lib/localFileQueue'
import { useAuthStore } from '@/stores/auth'
import type { AttachmentItem } from '@/types/api'

const props = defineProps<{
  correspondenceId: number
  canManage: boolean
}>()

const queryClient = useQueryClient()
const auth = useAuthStore()

const canEditDescription = computed(() => auth.hasPermission('correspondences.attachments.update'))

const { data: attachments, isPending } = useQuery({
  queryKey: ['correspondence-attachments', props.correspondenceId],
  queryFn: async () => {
    const { data } = await api.get<{ data: AttachmentItem[] }>(`/api/v1/correspondences/${props.correspondenceId}/attachments`)
    return data.data
  },
  refetchInterval: (query) => {
    const rows = query.state.data
    return rows?.some((a) => a.status === 'uploading' || a.status === 'processing') ? 1000 : false
  },
})

// Toast once when a file transitions into the failed state while watching.
const seenFailedIds = ref<Set<number> | null>(null)
watch(attachments, (rows) => {
  if (!rows) return
  const failed = rows.filter((a) => a.status === 'failed')
  if (seenFailedIds.value === null) {
    seenFailedIds.value = new Set(failed.map((a) => a.id))
    return
  }
  for (const failedAttachment of failed) {
    if (!seenFailedIds.value.has(failedAttachment.id)) {
      seenFailedIds.value.add(failedAttachment.id)
      toast.error(`فشل رفع المرفق «${failedAttachment.description}»${failedAttachment.failure_reason ? ` — ${failedAttachment.failure_reason}` : ''}`)
    }
  }
})

function invalidate(): void {
  void queryClient.invalidateQueries({ queryKey: ['correspondence-attachments', props.correspondenceId] })
  // Keep the attachments counter on the correspondence card up to date.
  void queryClient.invalidateQueries({ queryKey: ['correspondences'] })
  void queryClient.invalidateQueries({ queryKey: ['correspondence', props.correspondenceId] })
}

const editingId = ref<number | null>(null)
const editingDescription = ref('')

const updateDescriptionMutation = useMutation({
  mutationFn: async (attachment: AttachmentItem) => {
    await api.put(`/api/v1/correspondences/${props.correspondenceId}/attachments/${attachment.id}`, {
      description: editingDescription.value.trim(),
    })
  },
  onSuccess: () => {
    toast.success('تم تحديث وصف المرفق')
    editingId.value = null
    editingDescription.value = ''
    invalidate()
  },
  onError: (error) => toast.error(errorMessage(error)),
})

function startEditingDescription(attachment: AttachmentItem): void {
  editingId.value = attachment.id
  editingDescription.value = attachment.description
}

function cancelEditingDescription(): void {
  editingId.value = null
  editingDescription.value = ''
}

function saveDescription(attachment: AttachmentItem): void {
  if (!editingDescription.value.trim() || updateDescriptionMutation.isPending.value) return
  updateDescriptionMutation.mutate(attachment)
}

watch(attachments, (rows) => {
  if (!rows || editingId.value === null) return
  if (!rows.some((attachment) => attachment.id === editingId.value)) cancelEditingDescription()
})

const deleting = ref<AttachmentItem | null>(null)

const deleteMutation = useMutation({
  mutationFn: async (attachment: AttachmentItem) => {
    await api.delete(`/api/v1/correspondences/${props.correspondenceId}/attachments/${attachment.id}`)
  },
  onSuccess: () => {
    toast.success('تم حذف المرفق')
    deleting.value = null
    invalidate()
  },
  onError: (error) => toast.error(errorMessage(error)),
})

type QueuePhase = 'queued' | 'uploading' | 'processing' | 'error' | 'cancelled'

interface QueueRow {
  key: string
  file: File
  description: string
  phase: QueuePhase
  error: string | null
  attachmentId: number | null
  controller: AbortController | null
  retryable?: boolean
  localStorageId: string | null
  preloadProgress: number
  partSize: number | null
  partsCount: number | null
  uploadStarted: boolean
}

const queue = ref<QueueRow[]>([])
const dragOver = ref(false)

// Selection batches still being preloaded into browser storage (step 2).
// While this is non-zero the upload button must stay disabled.
const pendingLocalFileLoads = ref(0)

// Saved rows already represented by a queue row are hidden, so a file shows
// exactly one row in the single list: the queue row transforms in place
// (queued → uploading → processing → error) and the saved row takes over
// only when the file becomes ready.
const visibleAttachments = computed(() => {
  const trackedIds = new Set(
    queue.value
      .filter((row) => row.attachmentId !== null)
      .map((row) => row.attachmentId as number),
  )
  return (attachments.value ?? []).filter((attachment) => !trackedIds.has(attachment.id))
})

function serverAttachmentForRow(row: QueueRow): AttachmentItem | undefined {
  return attachments.value?.find((a) => a.id === row.attachmentId)
}

function serverProgressForRow(row: QueueRow): number {
  return serverAttachmentForRow(row)?.upload_progress ?? 0
}

function isProcessingRow(row: QueueRow): boolean {
  return row.phase === 'processing' || serverAttachmentForRow(row)?.status === 'processing'
}

// The safe-to-leave banner appears only once every local file has handed
// off to the backend (no queued/uploading rows left that still depend on
// this browser); error/cancelled rows do not block the other files.
const hasBackgroundProcessing = computed(() => {
  const anyProcessing = queue.value.some((row) => row.phase === 'processing')
    || (attachments.value ?? []).some((a) => a.status === 'processing')
  if (!anyProcessing) return false
  return !queue.value.some((row) =>
    row.phase === 'uploading'
    || (row.phase === 'queued' && !isProcessingRow(row)),
  )
})

const ACCEPT_ATTRIBUTE = ALLOWED_ATTACHMENT_EXTENSIONS.map((ext) => `.${ext}`).join(',')

const STATUS_LABELS: Record<AttachmentItem['status'], string> = {
  uploading: 'جارٍ الرفع',
  processing: 'جاري الرفع',
  ready: 'جاهز',
  failed: 'فشل الرفع',
}

const downloadingId = ref<number | null>(null)
const viewingId = ref<number | null>(null)

async function downloadAttachment(attachment: AttachmentItem, inline = false): Promise<void> {
  if (inline) {
    if (viewingId.value !== null) return
    viewingId.value = attachment.id
  } else {
    if (downloadingId.value !== null) return
    downloadingId.value = attachment.id
  }

  try {
    const { data } = await api.get<{ data: { url: string } }>(
      `/api/v1/correspondences/${props.correspondenceId}/attachments/${attachment.id}/download`,
      { params: inline ? { inline: 1 } : undefined },
    )
    const url = data.data.url

    if (inline) {
      const opened = window.open(url, '_blank')
      if (!opened) window.location.href = url
      return
    }

    // The signed URL is served as an attachment, so clicking a hidden
    // anchor starts the download without opening a new tab.
    const link = document.createElement('a')
    link.href = url
    link.download = attachment.original_name || attachment.description || ''
    link.rel = 'noopener'
    document.body.appendChild(link)
    link.click()
    link.remove()
  } catch (error) {
    toast.error(errorMessage(error))
  } finally {
    if (inline) viewingId.value = null
    else downloadingId.value = null
  }
}

interface StoredUploadSession {
  key: string
  localStorageId: string
  description: string
  fileName: string
  fileType: string
  fileSize: number
  uploadStarted: boolean
  attachmentId: number | null
  partSize: number | null
  partsCount: number | null
}

function sessionStorageKey(localStorageId: string): string {
  return `mew-attachment-upload:${localStorageId}`
}

function persistSession(row: QueueRow): void {
  if (!row.localStorageId) return
  try {
    const session: StoredUploadSession = {
      key: row.key,
      localStorageId: row.localStorageId,
      description: row.description,
      fileName: row.file.name,
      fileType: row.file.type,
      fileSize: row.file.size,
      uploadStarted: row.uploadStarted,
      attachmentId: row.attachmentId,
      partSize: row.partSize,
      partsCount: row.partsCount,
    }
    localStorage.setItem(sessionStorageKey(row.localStorageId), JSON.stringify(session))
  } catch {
    // Storage unavailable/full: the in-memory row still works this visit.
  }
}

function deleteStoredSession(localStorageId: string): void {
  try {
    localStorage.removeItem(sessionStorageKey(localStorageId))
  } catch {
    // Storage unavailable: nothing to clean up.
  }
}

function loadStoredSessions(correspondenceId: number): StoredUploadSession[] {
  const prefix = `mew-attachment-upload:${correspondenceId}:`
  const sessions: StoredUploadSession[] = []
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const storageKey = localStorage.key(index)
      if (!storageKey?.startsWith(prefix)) continue
      const parsed = JSON.parse(localStorage.getItem(storageKey) ?? '') as Partial<StoredUploadSession>
      if (typeof parsed.localStorageId === 'string' && typeof parsed.fileName === 'string' && typeof parsed.fileSize === 'number') {
        sessions.push(parsed as StoredUploadSession)
      }
    }
  } catch {
    // Storage unavailable: no sessions to restore.
  }
  return sessions
}

function dismissRow(key: string): void {
  const existing = queue.value.find((row) => row.key === key)
  if (existing?.localStorageId) {
    void deleteLocalQueueFiles(existing.localStorageId).catch(() => {})
    deleteStoredSession(existing.localStorageId)
  }
  queue.value = queue.value.filter((row) => row.key !== key)
}

// Pressing upload must survive a refresh: staged sessions are restored
// on load and uploads that had already started resume automatically.
onMounted(() => {
  void restoreLocalQueue()
})

async function restoreLocalQueue(): Promise<void> {
  const sessions = loadStoredSessions(props.correspondenceId)
  const toResume: QueueRow[] = []

  for (const session of sessions) {
    if (queue.value.some((row) => row.localStorageId === session.localStorageId)) continue
    try {
      const chunks = await loadLocalQueueChunks(session.localStorageId)
      const file = new File(chunks, session.fileName, { type: session.fileType })
      if (!chunks.length || file.size !== session.fileSize) {
        void deleteLocalQueueFiles(session.localStorageId).catch(() => {})
        deleteStoredSession(session.localStorageId)
        continue
      }
      const row: QueueRow = {
        key: session.key, file, description: session.description, preloadProgress: 1,
        phase: 'queued', error: null, attachmentId: session.attachmentId, controller: null, retryable: true,
        localStorageId: session.localStorageId, partSize: session.partSize, partsCount: session.partsCount,
        uploadStarted: session.uploadStarted,
      }
      queue.value.push(row)
      if (session.uploadStarted) toResume.push(row)
    } catch {
      deleteStoredSession(session.localStorageId)
    }
  }

  for (const row of toResume) {
    if (row.phase === 'queued') await resumeRow(row)
  }
}

async function resumeRow(row: QueueRow): Promise<void> {
  if (!row.attachmentId) {
    await runUpload(row)
    return
  }

  try {
    const status = await fetchTempStatus(row.attachmentId)
    if (status.status === 'ready') {
      invalidate()
      dismissRow(row.key)
      return
    }
    if (status.status === 'processing') {
      row.phase = 'processing'
      row.uploadStarted = true
      persistSession(row)
      invalidate()
      return
    }
    if (status.status === 'failed') {
      row.phase = 'error'
      row.error = status.failure_reason ?? 'فشل التحقق من الملف'
      row.retryable = true
      row.uploadStarted = false
      persistSession(row)
      return
    }
    await runUpload(row, status)
  } catch (error) {
    const statusCode = (error as unknown as { response?: { status?: number } }).response?.status
    if (statusCode === 404) {
      row.attachmentId = null
      row.partSize = null
      row.partsCount = null
      await runUpload(row)
      return
    }
    row.phase = 'error'
    row.error = errorMessage(error)
    row.uploadStarted = false
    persistSession(row)
  }
}

// The queue row stays until the server row reaches a final state: ready
// dismisses it (the saved row with the ✓ tick takes over), while failed
// converts it into an error row offering retry (the file is still here).
watch(attachments, (rows) => {
  if (!rows) return
  for (const row of [...queue.value]) {
    if (row.attachmentId === null) continue
    const serverRow = rows.find((a) => a.id === row.attachmentId)
    if (!serverRow) continue
    if (serverRow.status === 'ready') {
      invalidate()
      dismissRow(row.key)
    } else if (serverRow.status === 'failed') {
      row.phase = 'error'
      row.error = serverRow.failure_reason ?? 'فشل التحقق من الملف'
      row.uploadStarted = false
      persistSession(row)
    } else if (serverRow.status === 'processing' && row.phase === 'queued') {
      row.phase = 'processing'
    }
  }
})

async function saveRowDescription(row: QueueRow): Promise<void> {
  persistSession(row)
  if (row.phase !== 'queued') return
  if (!row.attachmentId || !row.description.trim()) return
  try {
    await api.put(`/api/v1/correspondences/${props.correspondenceId}/attachments/${row.attachmentId}`, {
      description: row.description.trim(),
    })
  } catch (error) {
    toast.error(errorMessage(error))
  }
}

interface TempStatusData {
  status: AttachmentItem['status']
  received_chunks: number[]
  received_bytes: number
  upload_progress: number
  handoff_completed: boolean
  failure_reason: string | null
}

const HANDOFF_CHUNK_SIZE = 4 * 1024 * 1024

async function fetchTempStatus(attachmentId: number): Promise<TempStatusData> {
  const { data } = await api.get<{ data: TempStatusData }>(
    `/api/v1/correspondences/${props.correspondenceId}/attachments/uploads/${attachmentId}/temp-status`,
  )
  return data.data
}

function sendTempChunk(row: QueueRow, index: number, chunk: Blob): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${apiUrl}/api/v1/correspondences/${props.correspondenceId}/attachments/uploads/${row.attachmentId}/temp-chunk`)
    xhr.withCredentials = true
    xhr.setRequestHeader('Accept', 'application/json')
    const xsrfToken = readXsrfToken()
    if (xsrfToken) {
      xhr.setRequestHeader('X-XSRF-TOKEN', xsrfToken)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve()
        return
      }
      let message = `Chunk upload failed (${xhr.status})`
      try {
        const parsed = JSON.parse(xhr.responseText) as { message?: string }
        if (parsed.message) message = parsed.message
      } catch {
        // Keep the generic status message.
      }
      reject(new Error(message))
    }
    xhr.onerror = () => reject(new Error('Chunk upload failed'))
    xhr.onabort = () => reject(new DOMException('Upload aborted', 'AbortError'))
    row.controller?.signal.addEventListener('abort', () => xhr.abort(), { once: true })
    const form = new FormData()
    form.append('index', String(index))
    form.append('chunk', chunk, `chunk-${index}`)
    xhr.send(form)
  })
}

async function sendMissingTempChunks(row: QueueRow, status: TempStatusData): Promise<void> {
  const totalChunks = Math.ceil(row.file.size / HANDOFF_CHUNK_SIZE)
  const received = new Set(status.received_chunks)

  for (let index = 0; index < totalChunks; index++) {
    if (row.controller?.signal.aborted) {
      throw new DOMException('Upload aborted', 'AbortError')
    }
    if (received.has(index)) continue
    const start = index * HANDOFF_CHUNK_SIZE
    const chunk = row.file.slice(start, Math.min(start + HANDOFF_CHUNK_SIZE, row.file.size))
    await sendTempChunk(row, index, chunk)
  }

  await api.post(
    `/api/v1/correspondences/${props.correspondenceId}/attachments/uploads/${row.attachmentId}/temp-complete`,
    { total_chunks: totalChunks },
  )
}

async function runUpload(row: QueueRow, initialStatus?: TempStatusData): Promise<void> {
  if (row.phase === 'uploading' || row.phase === 'processing') return

  const controller = new AbortController()
  row.controller = controller
  row.phase = 'uploading'
  row.error = null
  row.uploadStarted = true
  persistSession(row)

  try {
    if (!row.attachmentId) {
      const { data } = await api.post<{ data: AttachmentItem }>(
        `/api/v1/correspondences/${props.correspondenceId}/attachments/uploads`,
        {
          filename: row.file.name,
          size_bytes: row.file.size,
          description: row.description.trim() || undefined,
          content_type: row.file.type || undefined,
        },
      )
      row.attachmentId = data.data.id
      persistSession(row)
    }

    const status = initialStatus ?? await fetchTempStatus(row.attachmentId)
    if (status.status === 'ready') {
      invalidate()
      dismissRow(row.key)
      return
    }
    if (status.status === 'processing') {
      row.phase = 'processing'
      invalidate()
      return
    }
    if (status.status === 'failed') {
      row.phase = 'error'
      row.error = status.failure_reason ?? 'فشل التحقق من الملف'
      row.retryable = true
      row.uploadStarted = false
      persistSession(row)
      return
    }

    if (!status.handoff_completed) {
      await sendMissingTempChunks(row, status)
    }

    // Handoff done: the backend job chunks the staged file to S3 and
    // verifies it in the background, even if this tab goes away.
    row.phase = 'processing'
    invalidate()
  } catch (error) {
    row.uploadStarted = false
    const isAbort = error instanceof DOMException && error.name === 'AbortError'
    if (isAbort) {
      row.phase = 'cancelled'
      if (row.attachmentId) {
        void cancelAttachmentUpload(props.correspondenceId, row.attachmentId).catch(() => {})
        invalidate()
        row.attachmentId = null
        row.partSize = null
        row.partsCount = null
      }
    } else {
      row.phase = 'error'
      row.error = errorMessage(error)
      toast.error(row.error)
    }
    persistSession(row)
  } finally {
    row.controller = null
  }
}

function addFiles(files: FileList | File[]): void {
  const selectedFiles = Array.from(files)
  if (!selectedFiles.length) return

  pendingLocalFileLoads.value += 1
  const saves: Promise<unknown>[] = []

  for (const file of selectedFiles) {
    const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const problem = validateAttachmentFile(file)

    if (problem === 'extension') {
      queue.value.push({
        key, file, description: descriptionFromFilename(file.name), preloadProgress: 0,
        phase: 'error', error: 'امتداد الملف غير مسموح', attachmentId: null, controller: null, retryable: false, localStorageId: null, partSize: null, partsCount: null, uploadStarted: false,
      })
      continue
    }
    if (problem === 'size') {
      queue.value.push({
        key, file, description: descriptionFromFilename(file.name), preloadProgress: 0,
        phase: 'error', error: 'حجم الملف يتجاوز الحد الأقصى 10GB', attachmentId: null, controller: null, retryable: false, localStorageId: null, partSize: null, partsCount: null, uploadStarted: false,
      })
      continue
    }

    const localStorageId = `${props.correspondenceId}:${key}`
    const row: QueueRow = {
      key, file, description: descriptionFromFilename(file.name), preloadProgress: 0,
      phase: 'queued', error: null, attachmentId: null, controller: null, localStorageId,
      partSize: null, partsCount: null, uploadStarted: false,
    }
    queue.value.push(row)
    persistSession(row)

    // Step 2: auto-preload (read) the file into browser storage with its
    // own percentage counter; nothing uploads to S3 yet.
    saves.push(
      preloadFileToLocalQueue(localStorageId, props.correspondenceId, file, (ratio) => {
        const currentRow = queue.value.find((row) => row.key === key)
        if (!currentRow) return false
        currentRow.preloadProgress = ratio
        return true
      })
      .then(() => {
        if (!queue.value.some((row) => row.key === key)) {
          return deleteLocalQueueFiles(localStorageId)
        }
      })
      .catch(() => {
        const currentRow = queue.value.find((row) => row.key === key)
        void deleteLocalQueueFiles(localStorageId).catch(() => {})
        if (currentRow) {
          currentRow.localStorageId = null
          if (currentRow.phase === 'queued') {
            currentRow.phase = 'error'
            currentRow.error = 'تعذّر حفظ الملف محليًا في المتصفح'
            currentRow.retryable = false
          }
        }
      }),
    )
  }

  if (saves.length) {
    void Promise.allSettled(saves).finally(() => {
      pendingLocalFileLoads.value -= 1
    })
  } else {
    pendingLocalFileLoads.value -= 1
  }
}

// A selected file is ready to upload from the browser only once it has
// passed client-side validation and is sitting in the queued phase.
function isReadyToUpload(row: QueueRow): boolean {
  return row.phase === 'queued' && validateAttachmentFile(row.file) === null
}

const queuedRows = computed(() => queue.value.filter((row) => row.phase === 'queued'))

// Step 3 gate: the upload button enables only after the whole selected
// batch finished preloading into browser storage (step 2) and every file
// still held locally is ready — an invalid selection or a leftover
// error/cancelled/in-progress row blocks it until dismissed or retried.
const canStartUpload = computed(() =>
  pendingLocalFileLoads.value === 0
  && queuedRows.value.length > 0
  && queue.value.every(isReadyToUpload),
)

const uploadingAll = ref(false)

// Step 4: only pressing the upload button starts uploading, sequentially.
async function startAllUploads(): Promise<void> {
  if (uploadingAll.value || !canStartUpload.value) return
  uploadingAll.value = true
  queuedRows.value.forEach((row) => {
    row.uploadStarted = true
    persistSession(row)
  })
  try {
    for (const row of [...queuedRows.value]) {
      if (row.phase !== 'queued') continue
      await runUpload(row)
    }
  } finally {
    uploadingAll.value = false
  }
}

async function retryRow(row: QueueRow): Promise<void> {
  if (row.phase !== 'error' && row.phase !== 'cancelled') return

  // Clear the previous server-side attempt (best effort) so the retry
  // starts from a clean upload instead of leaving an orphan behind.
  if (row.attachmentId !== null) {
    const oldId = row.attachmentId
    const serverRow = (attachments.value ?? []).find((a) => a.id === oldId)
    try {
      if (serverRow?.status === 'failed') {
        await api.delete(`/api/v1/correspondences/${props.correspondenceId}/attachments/${oldId}`)
      } else if (serverRow) {
        await cancelAttachmentUpload(props.correspondenceId, oldId)
      }
    } catch {
      // The fresh upload below still proceeds; stale rows are cleaned up
      // server-side by the stale-upload sweep.
    }
    row.attachmentId = null
    invalidate()
  }

  row.error = null
  row.phase = 'queued'
  await runUpload(row)
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement
  if (input.files?.length) addFiles(input.files)
  input.value = ''
}

function onDrop(event: DragEvent): void {
  dragOver.value = false
  if (event.dataTransfer?.files.length) addFiles(event.dataTransfer.files)
}

// Keep the drag state while the pointer moves over child elements.
function onDragLeave(event: DragEvent): void {
  const next = event.relatedTarget as Node | null
  if (next && (event.currentTarget as HTMLElement).contains(next)) return
  dragOver.value = false
}

function cancelRow(row: QueueRow): void {
  row.controller?.abort()
}
</script>

<template>
  <section class="space-y-3">
    <h3 class="font-semibold">المرفقات</h3>

    <div
      v-if="hasBackgroundProcessing"
      role="status"
      class="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm"
    >
      <Info class="size-4 shrink-0 text-primary" />
      <p>يمكنك مغادرة هذه الصفحة أو إغلاق المتصفح تمامًا — سيستمر الرفع في الخلفية وسيكتمل حتى بعد المغادرة.</p>
    </div>

    <ul v-if="visibleAttachments.length || queue.length" class="divide-y rounded-lg border bg-card">
      <li v-for="attachment in visibleAttachments" :key="attachment.id" class="px-3 py-2.5">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <div v-if="editingId === attachment.id" class="flex min-w-0 flex-1 items-center gap-1">
          <Input
            v-model="editingDescription"
            placeholder="وصف المرفق"
            :disabled="updateDescriptionMutation.isPending.value"
            @keyup.enter="saveDescription(attachment)"
            @keyup.escape="cancelEditingDescription"
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label="حفظ الوصف"
            :disabled="!editingDescription.trim() || updateDescriptionMutation.isPending.value"
            @click="saveDescription(attachment)"
          >
            <Loader2 v-if="updateDescriptionMutation.isPending.value" class="size-4 animate-spin" />
            <Check v-else class="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="إلغاء التعديل"
            :disabled="updateDescriptionMutation.isPending.value"
            @click="cancelEditingDescription"
          >
            <X class="size-4" />
          </Button>
        </div>
        <span v-else-if="attachment.status === 'ready'" class="flex min-w-0 flex-1 items-center gap-2 text-start font-medium">
          <Button
            v-if="canEditDescription"
            variant="ghost"
            size="icon"
            class="size-7 shrink-0"
            aria-label="تعديل وصف المرفق"
            title="تعديل الوصف"
            @click="startEditingDescription(attachment)"
          >
            <Pencil class="size-3.5" />
          </Button>
          <span class="min-w-0 break-words">{{ attachment.description }}</span>
        </span>
        <span v-else class="flex min-w-0 flex-1 items-start gap-2 text-muted-foreground">
          <Button
            v-if="canEditDescription"
            variant="ghost"
            size="icon"
            class="size-7 shrink-0"
            aria-label="تعديل وصف المرفق"
            title="تعديل الوصف"
            @click="startEditingDescription(attachment)"
          >
            <Pencil class="size-3.5" />
          </Button>
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="min-w-0 break-words">{{ attachment.description }}</span>
            <span v-if="attachment.status === 'failed' && attachment.failure_reason" class="min-w-0 break-words text-xs text-destructive">{{ attachment.failure_reason }}</span>
          </span>
        </span>

        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 sm:flex-nowrap sm:gap-3">
        <span v-if="attachment.extension" class="w-10 shrink-0 text-center text-xs font-medium uppercase text-muted-foreground sm:w-12" dir="ltr">{{ attachment.extension }}</span>
        <span class="w-16 shrink-0 text-center text-xs text-muted-foreground sm:w-20" dir="ltr">{{ formatBytes(attachment.size_bytes) }}</span>
        <div class="flex w-16 shrink-0 items-center justify-center gap-2 sm:w-20">
        <span v-if="attachment.status === 'uploading' || attachment.status === 'processing'" class="shrink-0 text-xs text-muted-foreground" dir="ltr">
          {{ attachment.upload_progress }}%
        </span>
        <Loader2 v-if="attachment.status === 'uploading' || attachment.status === 'processing'" class="size-4 shrink-0 animate-spin" />
        <span
          v-else
          class="inline-flex shrink-0 items-center justify-center rounded-full border text-xs"
          :class="attachment.status === 'ready' ? 'size-6 p-0 text-green-700 border-green-300 dark:text-green-400' : 'px-2 py-0.5 text-destructive border-destructive/40'"
          :title="attachment.failure_reason ?? STATUS_LABELS[attachment.status]"
        >
          <Check v-if="attachment.status === 'ready'" class="size-3.5" aria-label="جاهز" />
          <template v-else>{{ STATUS_LABELS[attachment.status] }}</template>
        </span>
        </div>

        <div class="ms-auto flex shrink-0 items-center justify-end gap-1 sm:ms-0 sm:w-24">
        <Button
          v-if="attachment.status === 'ready' && isInlineableExtension(attachment.extension)"
          variant="ghost"
          size="icon"
          :aria-label="viewingId === attachment.id ? 'جارٍ الفتح' : 'عرض'"
          :title="viewingId === attachment.id ? 'جارٍ الفتح…' : 'عرض'"
          :disabled="viewingId === attachment.id"
          @click="downloadAttachment(attachment, true)"
        >
          <Loader2 v-if="viewingId === attachment.id" class="size-4 animate-spin" />
          <Eye v-else class="size-4" />
        </Button>
        <Button
          v-if="attachment.status === 'ready'"
          variant="ghost"
          size="icon"
          :aria-label="downloadingId === attachment.id ? 'جارٍ التنزيل' : 'تنزيل'"
          :title="downloadingId === attachment.id ? 'جارٍ التنزيل…' : 'تنزيل'"
          :disabled="downloadingId === attachment.id"
          @click="downloadAttachment(attachment)"
        >
          <Loader2 v-if="downloadingId === attachment.id" class="size-4 animate-spin" />
          <Download v-else class="size-4" />
        </Button>

        <Button
          v-if="canManage && (attachment.status === 'ready' || attachment.status === 'failed' || attachment.status === 'processing')"
          variant="ghost"
          size="icon"
          aria-label="حذف المرفق"
          :disabled="deleteMutation.isPending.value"
          @click="deleting = attachment"
        >
          <Trash2 class="size-4 text-destructive" />
        </Button>
        </div>
        </div>
        </div>
        <div v-if="attachment.status === 'uploading' || attachment.status === 'processing'" class="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
          <div class="h-full bg-primary transition-all" :style="{ width: `${attachment.upload_progress}%` }" />
        </div>
      </li>

      <li v-for="row in queue" :key="row.key" class="px-3 py-2.5">
        <div class="space-y-2">
          <div class="flex items-start gap-2">
            <span class="min-w-0 flex-1 break-all text-sm" dir="ltr">{{ row.file.name }}</span>
            <Button
              v-if="row.phase === 'uploading'"
              variant="ghost"
              size="icon"
              class="shrink-0"
              aria-label="إلغاء الرفع"
              @click="cancelRow(row)"
            >
              <X class="size-4" />
            </Button>
            <Button
              v-else
              variant="ghost"
              size="icon"
              class="shrink-0"
              aria-label="إغلاق"
              @click="dismissRow(row.key)"
            >
              <X class="size-4" />
            </Button>
          </div>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span class="w-10 shrink-0 text-center text-xs font-medium uppercase text-muted-foreground sm:w-12" dir="ltr">{{ attachmentExtension(row.file.name) }}</span>
            <span class="w-16 shrink-0 text-center text-xs text-muted-foreground sm:w-20" dir="ltr">{{ formatBytes(row.file.size) }}</span>
            <div class="flex min-w-0 shrink-0 items-center justify-center gap-2">
            <template v-if="isProcessingRow(row)">
              <span class="shrink-0 text-xs text-muted-foreground" dir="ltr">{{ serverProgressForRow(row) }}%</span>
              <Loader2 class="size-4 shrink-0 animate-spin" />
            </template>
            <span v-if="row.phase === 'queued' && row.preloadProgress < 1" class="shrink-0 text-xs text-muted-foreground" dir="ltr">
              {{ Math.round(row.preloadProgress * 100) }}%
            </span>
            <Loader2 v-if="row.phase === 'queued' && row.preloadProgress < 1" class="size-4 shrink-0 animate-spin" />
            <span v-if="row.phase === 'queued' && row.preloadProgress >= 1 && !isProcessingRow(row)" class="shrink-0 text-xs text-muted-foreground">بانتظار الرفع</span>
            </div>
          </div>

          <Input
            v-if="row.phase === 'queued' && !isProcessingRow(row)"
            v-model="row.description"
            placeholder="وصف المرفق"
            @change="saveRowDescription(row)"
          />

          <div v-if="row.phase === 'queued' && row.preloadProgress < 1" class="h-1.5 overflow-hidden rounded-full bg-muted">
            <div class="h-full bg-primary transition-all" :style="{ width: `${Math.round(row.preloadProgress * 100)}%` }" />
          </div>

          <div v-if="isProcessingRow(row)" class="h-1.5 overflow-hidden rounded-full bg-muted">
            <div class="h-full bg-primary transition-all" :style="{ width: `${serverProgressForRow(row)}%` }" />
          </div>

          <div v-if="row.phase === 'error'" class="flex items-center gap-2">
            <p class="min-w-0 flex-1 text-sm text-destructive">{{ row.error }}</p>
            <Button
              v-if="row.retryable !== false"
              type="button"
              variant="outline"
              size="sm"
              class="shrink-0"
              @click="retryRow(row)"
            >
              <Upload class="size-4" />
              إعادة المحاولة
            </Button>
          </div>
          <div v-else-if="row.phase === 'cancelled'" class="flex items-center gap-2">
            <p class="min-w-0 flex-1 text-sm text-muted-foreground">تم إلغاء الرفع</p>
            <Button type="button" variant="outline" size="sm" class="shrink-0" @click="retryRow(row)">
              <Upload class="size-4" />
              إعادة المحاولة
            </Button>
          </div>
        </div>
      </li>
    </ul>

    <p v-else-if="!isPending" class="rounded-md border border-dashed py-6 text-center text-sm text-muted-foreground">
      لا توجد مرفقات بعد
    </p>

    <div v-if="canManage" class="rounded-lg border border-dashed p-4 text-center">
      <label
        for="attachment-file"
        class="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2"
        :class="dragOver ? 'border-primary bg-primary/10 ring-2 ring-primary/40' : 'border-muted-foreground/30 bg-muted/30 hover:border-primary/60 hover:bg-primary/5'"
        @dragover.prevent="dragOver = true"
        @dragenter.prevent="dragOver = true"
        @dragleave="onDragLeave"
        @drop.prevent="onDrop"
      >
        <FileUp class="size-8" :class="dragOver ? 'text-primary' : 'text-muted-foreground'" />
        <span class="text-sm font-semibold" :class="dragOver && 'text-primary'">
          {{ dragOver ? 'أفلت الملفات هنا' : 'اسحب الملفات وأفلتها هنا' }}
        </span>
        <span class="text-xs text-muted-foreground">أو انقر في أي مكان لاختيار الملفات من جهازك</span>
        <input
          id="attachment-file"
          type="file"
          multiple
          :accept="ACCEPT_ATTRIBUTE"
          class="sr-only"
          @change="onFileChange"
        />
      </label>
      <div class="mt-3">
        <Button type="button" size="sm" :disabled="!canStartUpload || uploadingAll" @click="startAllUploads">
          <Upload class="size-4" />
          رفع الملفات{{ queuedRows.length ? ` (${queuedRows.length})` : '' }}
        </Button>
      </div>
      <p class="mt-2 text-xs text-muted-foreground">
        PDF، صور، DWG/DWF، ZIP/RAR/7Z — بحد أقصى 10GB للملف الواحد. اختر الملفات ثم اضغط «رفع الملفات» لبدء الرفع في الخلفية.
      </p>
    </div>

    <ConfirmDialog
      :open="deleting !== null"
      title="حذف المرفق"
      :message="`سيتم حذف المرفق «${deleting?.description ?? ''}» نهائياً. هل أنت متأكد؟`"
      confirm-label="حذف"
      destructive
      :loading="deleteMutation.isPending.value"
      @update:open="(value) => { if (!value) deleting = null }"
      @confirm="deleting && deleteMutation.mutate(deleting)"
    />
  </section>
</template>
