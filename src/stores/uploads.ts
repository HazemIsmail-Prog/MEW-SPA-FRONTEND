import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

export type TrackedUploadPhase = 'queued' | 'uploading' | 'processing' | 'error' | 'cancelled'

export interface TrackedUpload {
  key: string
  correspondenceId: number
  attachmentId: number | null
  fileName: string
  description: string
  phase: TrackedUploadPhase
  stage: number
  progress: number
  cancel: (() => Promise<void>) | null
  // Epoch ms when the item entered server-side verification;
  // used to detect a verification that never finishes.
  processingSince: number | null
}

// The visible pipeline of one upload, from selecting the file until
// the saved attachment appears in the list.
export const UPLOAD_STEP_LABELS = [
  'تم اختيار الملف',
  'تجهيز جلسة الرفع وروابط الأجزاء',
  'رفع أجزاء الملف إلى التخزين',
  'تجميع الملف في التخزين',
  'التحقق من سلامة الملف',
  'اكتمل الرفع',
] as const

/**
 * Mirror of in-flight attachment uploads backing the attachments
 * section summary. Entries are pushed directly by the upload engine
 * and rehydrated from server rows on each visit; cancelling
 * delegates back to the owning row's cancel handler.
 */
export const useUploadsStore = defineStore('uploads', () => {
  const items = ref<TrackedUpload[]>([])

  // Correspondences whose upload batch has been started (the user
  // pressed upload). Their still-queued files are part of the batch
  // and belong in the summary alongside the running one.
  const batchStartedCorrespondenceIds = ref<number[]>([])

  function setBatchStarted(correspondenceId: number, started: boolean): void {
    batchStartedCorrespondenceIds.value = started
      ? [...new Set([...batchStartedCorrespondenceIds.value, correspondenceId])]
      : batchStartedCorrespondenceIds.value.filter((id) => id !== correspondenceId)
  }

  // Everything not yet completely done: uploading and verifying,
  // errored attachments awaiting retry/dismissal, plus queued files
  // of a started batch. Merely selected (queued, no batch started)
  // files do not surface in the summary until the user presses
  // upload. The summary stays until each attachment is completely done.
  const activeItems = computed(() =>
    items.value.filter(
      (item) =>
        item.phase === 'uploading' ||
        item.phase === 'processing' ||
        item.phase === 'error' ||
        (item.phase === 'queued' && batchStartedCorrespondenceIds.value.includes(item.correspondenceId)),
    ),
  )

  function upsert(
    item: Omit<TrackedUpload, 'cancel' | 'processingSince'> & {
      cancel?: TrackedUpload['cancel']
      // Optional caller-supplied start of verification (e.g. the
      // server row's updated_at when rehydrating after a refresh).
      processingSince?: number | null
    },
  ): void {
    const existing = items.value.find((entry) => entry.key === item.key)
    const processingSince =
      item.phase === 'processing'
        ? (item.processingSince ??
          (existing?.phase === 'processing' && existing.processingSince !== null
            ? existing.processingSince
            : Date.now()))
        : null
    if (existing) {
      Object.assign(existing, item, { cancel: item.cancel ?? existing.cancel, processingSince })
    } else {
      items.value.push({ ...item, cancel: item.cancel ?? null, processingSince })
    }
  }

  function remove(key: string): void {
    items.value = items.value.filter((entry) => entry.key !== key)
  }

  function removeForCorrespondence(correspondenceId: number): void {
    items.value = items.value.filter((entry) => entry.correspondenceId !== correspondenceId)
  }

  async function cancel(key: string): Promise<void> {
    await items.value.find((entry) => entry.key === key)?.cancel?.()
  }

  return { items, activeItems, upsert, remove, removeForCorrespondence, setBatchStarted, cancel }
})
