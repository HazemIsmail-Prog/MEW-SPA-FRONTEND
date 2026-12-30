<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import {
  AlertTriangle,
  Check,
  Download,
  Eye,
  FileUp,
  Loader2,
  Pencil,
  Trash2,
  Upload,
  X,
} from "lucide-vue-next";
import { computed, ref, useId, watch } from "vue";
import { toast } from "vue-sonner";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import WorkerDownAlert from "@/components/common/WorkerDownAlert.vue";
import Button from "@/components/ui/button/Button.vue";
import { useWorkerDownAlert } from "@/composables/useWorkerDownAlert";
import Input from "@/components/ui/input/Input.vue";

import { api, errorMessage } from "@/lib/api";
import {
  ALLOWED_ATTACHMENT_EXTENSIONS,
  attachmentExtension,
  cancelAttachmentUpload,
  descriptionFromFilename,
  formatBytes,
  isInlineableExtension,
  validateAttachmentFile,
} from "@/lib/attachments";
import { useAuthStore } from "@/stores/auth";
import {
  UPLOAD_STEP_LABELS as UPLOAD_STEPS,
  useUploadsStore,
} from "@/stores/uploads";
import type { AttachmentItem } from "@/types/api";

const props = withDefaults(
  defineProps<{
    correspondenceId: number;
    canManage: boolean;
    compact?: boolean;
  }>(),
  { compact: false },
);

const queryClient = useQueryClient();
const auth = useAuthStore();

const canEditDescription = computed(() =>
  auth.hasPermission("correspondences.attachments.update"),
);

// Each instance mounts its own file input; a unique id keeps every
// dropzone label pointed at its own input.
const fileInputId = useId();

const { data: attachments, isPending } = useQuery({
  queryKey: ["correspondence-attachments", props.correspondenceId],
  queryFn: async () => {
    const { data } = await api.get<{ data: AttachmentItem[] }>(
      `/api/v1/correspondences/${props.correspondenceId}/attachments`,
    );
    return data.data;
  },
  refetchInterval: (query) => {
    const rows = query.state.data;
    return rows?.some(
      (a) => a.status === "uploading" || a.status === "processing",
    )
      ? 1000
      : false;
  },
  // Never reuse cached attachments: every panel open fetches the current version.
  staleTime: 0,
  gcTime: 0,
});

// Toast once when a file transitions into the failed state while watching.
const seenFailedIds = ref<Set<number> | null>(null);
watch(attachments, (rows) => {
  if (!rows) return;
  const failed = rows.filter((a) => a.status === "failed");
  if (seenFailedIds.value === null) {
    seenFailedIds.value = new Set(failed.map((a) => a.id));
    return;
  }
  for (const failedAttachment of failed) {
    if (!seenFailedIds.value.has(failedAttachment.id)) {
      seenFailedIds.value.add(failedAttachment.id);
      toast.error(
        `فشل رفع المرفق «${failedAttachment.description}»${failedAttachment.failure_reason ? ` — ${failedAttachment.failure_reason}` : ""}`,
      );
    }
  }
});

function invalidate(): void {
  void queryClient.invalidateQueries({
    queryKey: ["correspondence-attachments", props.correspondenceId],
  });
  // Keep the attachments counters on correspondence cards up to date
  // (the incomplete-attachments pill on the list and follow-ups).
  void queryClient.invalidateQueries({ queryKey: ["correspondences"] });
  void queryClient.invalidateQueries({ queryKey: ["follow-ups"] });
  void queryClient.invalidateQueries({
    queryKey: ["correspondence", props.correspondenceId],
  });
}

const editingId = ref<number | null>(null);
const editingDescription = ref("");

const updateDescriptionMutation = useMutation({
  mutationFn: async (attachment: AttachmentItem) => {
    await api.put(
      `/api/v1/correspondences/${props.correspondenceId}/attachments/${attachment.id}`,
      {
        description: editingDescription.value.trim(),
      },
    );
  },
  onSuccess: () => {
    toast.success("تم تحديث وصف المرفق");
    editingId.value = null;
    editingDescription.value = "";
    invalidate();
  },
  onError: (error) => toast.error(errorMessage(error)),
});

function startEditingDescription(attachment: AttachmentItem): void {
  editingId.value = attachment.id;
  editingDescription.value = attachment.description;
}

function cancelEditingDescription(): void {
  editingId.value = null;
  editingDescription.value = "";
}

function saveDescription(attachment: AttachmentItem): void {
  if (
    !editingDescription.value.trim() ||
    updateDescriptionMutation.isPending.value
  )
    return;
  updateDescriptionMutation.mutate(attachment);
}

watch(attachments, (rows) => {
  if (!rows || editingId.value === null) return;
  if (!rows.some((attachment) => attachment.id === editingId.value))
    cancelEditingDescription();
});

const deleting = ref<AttachmentItem | null>(null);

const deleteMutation = useMutation({
  mutationFn: async (attachment: AttachmentItem) => {
    // An in-progress upload must be aborted first so its S3 multipart
    // upload is cleaned up instead of orphaned parts.
    if (attachment.status === "uploading") {
      await cancelAttachmentUpload(props.correspondenceId, attachment.id);
      return;
    }
    await api.delete(
      `/api/v1/correspondences/${props.correspondenceId}/attachments/${attachment.id}`,
    );
  },
  onSuccess: () => {
    toast.success("تم حذف المرفق");
    deleting.value = null;
    invalidate();
  },
  onError: (error) => toast.error(errorMessage(error)),
});

type QueuePhase = "queued" | "uploading" | "processing" | "error" | "cancelled";

interface QueueRow {
  key: string;
  file: File;
  description: string;
  phase: QueuePhase;
  error: string | null;
  attachmentId: number | null;
  controller: AbortController | null;
  retryable?: boolean;
  uploadProgress: number;
  // Index into UPLOAD_STEPS of the step currently running; steps
  // before it are done, steps after it are still pending.
  stage: number;
}



const queue = ref<QueueRow[]>([]);
const dragOver = ref(false);

// Mirror in-flight uploads into the uploads store backing the
// section summary. Updates are pushed directly by the upload engine
// (not via a watcher), so tracking stays live even after this
// section unmounts — navigating to another route or switching
// correspondence does not stop the upload closure from reporting
// progress to the store.
const uploadsStore = useUploadsStore();

// Saved rows already represented by a queue row (or by a rehydrated
// server upload in the summary) are hidden, so a file shows exactly
// one row in the single list: the queue row transforms in place
// (queued → uploading → processing → error) and the saved row takes
// over only when the file becomes ready.
const visibleAttachments = computed(() => {
  const trackedIds = new Set(
    queue.value
      .filter((row) => row.attachmentId !== null)
      .map((row) => row.attachmentId as number),
  );
  for (const item of uploadsStore.items) {
    if (item.attachmentId !== null) trackedIds.add(item.attachmentId);
  }
  return (attachments.value ?? []).filter(
    (attachment) => !trackedIds.has(attachment.id),
  );
});

const totalCount = computed(
  () => visibleAttachments.value.length + queue.value.length,
);

function syncUpload(row: QueueRow): void {
  uploadsStore.upsert({
    key: row.key,
    correspondenceId: props.correspondenceId,
    attachmentId: row.attachmentId,
    fileName: row.file.name,
    description: row.description,
    phase: row.phase,
    stage: row.stage,
    progress: row.uploadProgress,
  });
}

function setStage(row: QueueRow, stage: number): void {
  row.stage = stage;
  syncUpload(row);
}

// The section summary lists this correspondence's in-flight
// uploads, with worker-down detection and the same warnings.
const sectionActiveItems = computed(() =>
  uploadsStore.activeItems.filter(
    (item) => item.correspondenceId === props.correspondenceId,
  ),
);

const sectionProcessingItems = computed(() =>
  sectionActiveItems.value.filter((item) => item.phase === "processing"),
);

const { showWorkerAlert: showSectionWorkerAlert } =
  useWorkerDownAlert(sectionProcessingItems);

const hasSectionBrowserDependentUpload = computed(() =>
  sectionActiveItems.value.some(
    (item) => item.phase === "queued" || item.phase === "uploading",
  ),
);

const hasSectionErrorUpload = computed(() =>
  sectionActiveItems.value.some((item) => item.phase === "error"),
);

const cancellingUploadKey = ref<string | null>(null);

async function cancelTrackedUpload(key: string): Promise<void> {
  if (cancellingUploadKey.value !== null) return;
  cancellingUploadKey.value = key;
  try {
    await uploadsStore.cancel(key);
  } finally {
    cancellingUploadKey.value = null;
  }
}

function serverAttachmentForRow(row: QueueRow): AttachmentItem | undefined {
  return attachments.value?.find((a) => a.id === row.attachmentId);
}

function serverProgressForRow(row: QueueRow): number {
  return serverAttachmentForRow(row)?.upload_progress ?? 0;
}

function isProcessingRow(row: QueueRow): boolean {
  return (
    row.phase === "processing" ||
    serverAttachmentForRow(row)?.status === "processing"
  );
}

const ACCEPT_ATTRIBUTE = ALLOWED_ATTACHMENT_EXTENSIONS.map(
  (ext) => `.${ext}`,
).join(",");

const STATUS_LABELS: Record<AttachmentItem["status"], string> = {
  uploading: "جارٍ الرفع",
  processing: "جاري الرفع",
  ready: "جاهز",
  failed: "فشل الرفع",
};

const downloadingId = ref<number | null>(null);
const viewingId = ref<number | null>(null);

async function viewAttachment(attachment: AttachmentItem): Promise<void> {
  if (viewingId.value !== null) return;
  viewingId.value = attachment.id;

  try {
    const { data } = await api.get<{ data: { url: string } }>(
      `/api/v1/correspondences/${props.correspondenceId}/attachments/${attachment.id}/download`,
      { params: { inline: 1 } },
    );
    const opened = window.open(data.data.url, "_blank");
    if (!opened) window.location.href = data.data.url;
  } catch (error) {
    toast.error(errorMessage(error));
  } finally {
    viewingId.value = null;
  }
}

async function downloadAttachment(attachment: AttachmentItem): Promise<void> {
  if (downloadingId.value !== null) return;
  downloadingId.value = attachment.id;

  try {
    const { data } = await api.get<{ data: { url: string } }>(
      `/api/v1/correspondences/${props.correspondenceId}/attachments/${attachment.id}/download`,
    );
    // The signed URL is served as an attachment, so clicking a hidden
    // anchor starts the download without opening a new tab.
    const link = document.createElement("a");
    link.href = data.data.url;
    link.download = attachment.original_name || attachment.description || "";
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  } catch (error) {
    toast.error(errorMessage(error));
  } finally {
    downloadingId.value = null;
  }
}

function dismissRow(key: string): void {
  queue.value = queue.value.filter((row) => row.key !== key);
  uploadsStore.remove(key);
}



// The queue row stays until the server row reaches a final state: ready
// dismisses it (the saved row takes over), while failed converts it into
// an error row offering retry (the file is still here).
watch(attachments, (rows) => {
  if (!rows) return;
  for (const row of [...queue.value]) {
    if (row.attachmentId === null) continue;
    const serverRow = rows.find((a) => a.id === row.attachmentId);
    if (!serverRow) continue;
    if (serverRow.status === "ready") {
      setStage(row, 5);
      invalidate();
      dismissRow(row.key);
    } else if (serverRow.status === "failed") {
      row.phase = "error";
      row.error = serverRow.failure_reason ?? "فشل التحقق من الملف";
      row.retryable = true;
      syncUpload(row);
    } else if (serverRow.status === "processing" && row.phase === "queued") {
      row.phase = "processing";
      setStage(row, 4);
    }
  }
});





// Rehydrate the summary from server-side attachments that are
// still uncompleted but have no local queue row — e.g. after a page
// refresh or when revisiting this correspondence in a new session.
// The in-memory local queue cannot survive that, but the server rows
// (uploading/processing/failed) can, and every visit re-fetches them
// (staleTime/gcTime are 0), so the summary reappears as long as any
// attachment is unfinished. Rows owned by a local queue entry are
// skipped: that row already drives the store entry. Cancelling a
// rehydrated row has no local file to abort or retry, so it deletes
// the server attachment (aborting the multipart upload first while
// still uploading) and drops the summary entry.
function serverUploadKey(attachmentId: number): string {
  return `server-attachment-${attachmentId}`;
}

async function cancelServerAttachment(attachment: AttachmentItem): Promise<void> {
  try {
    if (attachment.status === "uploading") {
      await cancelAttachmentUpload(props.correspondenceId, attachment.id);
    } else {
      await api.delete(
        `/api/v1/correspondences/${props.correspondenceId}/attachments/${attachment.id}`,
      );
    }
  } catch {
    // The server row may already be finished or gone; drop the local
    // summary entry regardless and let the refetch reconcile.
  }
  uploadsStore.remove(serverUploadKey(attachment.id));
  invalidate();
}

watch(attachments, (rows) => {
  if (!rows) return;
  const unfinishedIds = new Set<number>();

  for (const attachment of rows) {
    if (attachment.status === "ready") continue;
    unfinishedIds.add(attachment.id);
    if (queue.value.some((row) => row.attachmentId === attachment.id)) continue;

    const phase: QueuePhase =
      attachment.status === "uploading"
        ? "uploading"
        : attachment.status === "processing"
          ? "processing"
          : "error";
    const stage =
      phase === "uploading"
        ? attachment.upload_progress >= 100
          ? 3
          : 2
        : attachment.upload_progress >= 100 || phase === "processing"
          ? 4
          : 2;
    const updatedAt = attachment.updated_at
      ? Date.parse(attachment.updated_at)
      : Number.NaN;

    const existing = uploadsStore.items.find(
      (item) => item.attachmentId === attachment.id,
    );
    uploadsStore.upsert({
      key: existing?.key ?? serverUploadKey(attachment.id),
      correspondenceId: props.correspondenceId,
      attachmentId: attachment.id,
      fileName: attachment.original_name || attachment.description,
      description: attachment.description,
      phase,
      stage,
      progress: phase === "processing" ? 100 : attachment.upload_progress,
      processingSince:
        phase === "processing" && Number.isFinite(updatedAt)
          ? updatedAt
          : undefined,
      cancel: () => cancelServerAttachment(attachment),
    });
  }

  // Drop rehydrated entries whose server row finished (ready) or
  // disappeared (deleted/cancelled) since the previous fetch, and
  // refresh the correspondence lists so the card's
  // incomplete-attachments pill clears as soon as the last
  // attachment completes in the background.
  let removedRehydrated = false;
  for (const item of [...uploadsStore.items]) {
    if (
      item.key.startsWith("server-attachment-") &&
      item.correspondenceId === props.correspondenceId &&
      item.attachmentId !== null &&
      !unfinishedIds.has(item.attachmentId)
    ) {
      uploadsStore.remove(item.key);
      removedRehydrated = true;
    }
  }
  if (removedRehydrated) invalidate();
});

// Parts are uploaded browser-direct to S3 with presigned URLs: no
// request passes through the PHP server, no server-side staging or
// part jobs wait in the queue. The server only completes the
// multipart upload and verifies the file afterwards.
const DIRECT_UPLOAD_CONCURRENCY = 8;
const PART_URL_BATCH = 100;

interface DirectUploadStatus {
  status: AttachmentItem["status"];
  parts: Record<string, string>;
  last_activity_at: number | null;
  failure_reason: string | null;
}

interface PartPlan {
  urls: { part_number: number; url: string }[];
  partSize: number;
  partsCount: number;
}

async function fetchDirectStatus(
  attachmentId: number,
): Promise<DirectUploadStatus> {
  const { data } = await api.get<{ data: DirectUploadStatus }>(
    `/api/v1/correspondences/${props.correspondenceId}/attachments/uploads/${attachmentId}/uploaded-parts`,
  );
  return data.data;
}

async function fetchPartPlan(attachmentId: number): Promise<PartPlan> {
  const urls: PartPlan["urls"] = [];
  let partSize = 0;
  let partsCount = 0;

  for (let from = 1; from <= (partsCount || 1); from += PART_URL_BATCH) {
    const { data } = await api.get<{
      data: {
        urls: PartPlan["urls"];
        part_size: number;
        parts_count: number;
      };
    }>(
      `/api/v1/correspondences/${props.correspondenceId}/attachments/uploads/${attachmentId}/parts`,
      { params: { from, count: PART_URL_BATCH } },
    );
    partSize = data.data.part_size;
    partsCount = data.data.parts_count;
    if (!data.data.urls.length) break;
    urls.push(...data.data.urls);
  }

  return { urls, partSize, partsCount };
}

function partByteSize(
  row: QueueRow,
  partNumber: number,
  partSize: number,
): number {
  const start = (partNumber - 1) * partSize;
  return Math.max(0, Math.min(partSize, row.file.size - start));
}

function putPart(
  row: QueueRow,
  url: string,
  body: Blob,
  onLoad: (loaded: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onLoad(event.loaded);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
        return;
      }
      reject(new Error(`Uploaded part failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Uploaded part failed"));
    xhr.onabort = () =>
      reject(new DOMException("Upload aborted", "AbortError"));
    row.controller?.signal.addEventListener("abort", () => xhr.abort(), {
      once: true,
    });
    xhr.send(body);
  });
}

// A single failed part must not fail a multi-GB upload: transient
// failures (network drop, 5xx, throttling) retry the same part a few
// times with backoff before the row is marked as failed.
const PART_RETRY_ATTEMPTS = 3;
const PART_RETRY_DELAYS_MS = [500, 1500, 4000];

function isRetryablePartError(error: unknown): boolean {
  if (error instanceof DOMException) return false;
  if (!(error instanceof Error)) return false;
  if (error.message === "Uploaded part failed") return true;
  const status = Number(
    error.message.match(/Uploaded part failed \((\d+)\)/)?.[1],
  );
  return status >= 500 || status === 408 || status === 429;
}

function waitForPartRetry(row: QueueRow, delayMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, delayMs);
    row.controller?.signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Upload aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

async function putPartWithRetry(
  row: QueueRow,
  url: string,
  body: Blob,
  onLoad: (loaded: number) => void,
): Promise<void> {
  let lastError: unknown = null;

  for (let attempt = 0; attempt < PART_RETRY_ATTEMPTS; attempt++) {
    if (row.controller?.signal.aborted) {
      throw new DOMException("Upload aborted", "AbortError");
    }
    try {
      await putPart(row, url, body, onLoad);
      return;
    } catch (error) {
      lastError = error;
      if (!isRetryablePartError(error) || attempt + 1 >= PART_RETRY_ATTEMPTS) {
        throw error;
      }
      onLoad(0);
      await waitForPartRetry(row, PART_RETRY_DELAYS_MS[attempt] ?? 4000);
    }
  }

  throw lastError ?? new Error("Uploaded part failed");
}

async function uploadMissingParts(
  row: QueueRow,
  plan: PartPlan,
  existingParts: Record<string, string>,
): Promise<void> {
  const existing = new Set(Object.keys(existingParts).map(Number));
  const missing = plan.urls.filter((part) => !existing.has(part.part_number));

  let completedBytes = 0;
  for (const partNumber of existing) {
    completedBytes += partByteSize(row, partNumber, plan.partSize);
  }

  const inFlight = new Map<number, number>();
  const publishProgress = (): void => {
    let loaded = completedBytes;
    for (const bytes of inFlight.values()) loaded += bytes;
    const next =
      row.file.size > 0
        ? Math.min(100, Math.round((loaded / row.file.size) * 100))
        : 0;
    if (next !== row.uploadProgress) {
      row.uploadProgress = next;
      syncUpload(row);
    }
  };
  publishProgress();

  let cursor = 0;
  const workers = Array.from(
    { length: Math.min(DIRECT_UPLOAD_CONCURRENCY, missing.length) },
    async (): Promise<void> => {
      while (cursor < missing.length) {
        if (row.controller?.signal.aborted) {
          throw new DOMException("Upload aborted", "AbortError");
        }
        const part = missing[cursor++]!;
        const start = (part.part_number - 1) * plan.partSize;
        const body = row.file.slice(
          start,
          start + partByteSize(row, part.part_number, plan.partSize),
        );
        await putPartWithRetry(row, part.url, body, (loaded) => {
          inFlight.set(part.part_number, loaded);
          publishProgress();
        });
        inFlight.delete(part.part_number);
        completedBytes += body.size;
        publishProgress();
      }
    },
  );

  await Promise.all(workers);
}

async function runUpload(row: QueueRow): Promise<void> {
  if (row.phase === "uploading" || row.phase === "processing") return;

  const controller = new AbortController();
  row.controller = controller;
  row.phase = "uploading";
  row.error = null;
  row.uploadProgress = 0;
  setStage(row, 1);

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
      );
      row.attachmentId = data.data.id;
      invalidate();
    }

    const status = await fetchDirectStatus(row.attachmentId);
    if (status.status === "ready") {
      setStage(row, 5);
      invalidate();
      dismissRow(row.key);
      return;
    }
    if (status.status === "processing") {
      row.phase = "processing";
      setStage(row, 4);
      row.uploadProgress = 100;
      invalidate();
      return;
    }
    if (status.status === "failed") {
      row.phase = "error";
      row.error = status.failure_reason ?? "فشل التحقق من الملف";
      row.retryable = true;
      return;
    }

    const plan = await fetchPartPlan(row.attachmentId);
    setStage(row, 2);
    await uploadMissingParts(row, plan, status.parts);

    // Re-read parts from S3 instead of trusting PUT response headers:
    // browsers may not expose the ETag header without CORS expose rules.
    const finalStatus = await fetchDirectStatus(row.attachmentId);
    const parts = Object.entries(finalStatus.parts)
      .map(([partNumber, etag]) => ({
        part_number: Number(partNumber),
        etag,
      }))
      .sort((a, b) => a.part_number - b.part_number);

    if (parts.length !== plan.partsCount) {
      throw new Error(
        `Uploaded parts are incomplete (${parts.length}/${plan.partsCount}).`,
      );
    }

    setStage(row, 3);
    await api.post(
      `/api/v1/correspondences/${props.correspondenceId}/attachments/uploads/${row.attachmentId}/complete`,
      { parts },
    );

    // Bytes are in S3; only verification remains, on the server.
    row.phase = "processing";
    setStage(row, 4);
    row.uploadProgress = 100;
    invalidate();
  } catch (error) {
    const isAbort =
      error instanceof DOMException && error.name === "AbortError";
    if (isAbort) {
      row.phase = "cancelled";
      row.error = null;
      if (row.attachmentId) {
        void cancelAttachmentUpload(
          props.correspondenceId,
          row.attachmentId,
        ).catch(() => {});
        invalidate();
        row.attachmentId = null;
      }
    } else {
      row.phase = "error";
      row.error = describeUploadError(error);
      toast.error(row.error);
    }
    syncUpload(row);
  } finally {
    row.controller = null;
  }
}

function describeUploadError(error: unknown): string {
  if (
    error instanceof Error &&
    error.message.includes("Uploaded part failed (")
  ) {
    const status = Number(
      (error.message.match(/Uploaded part failed \((\d+)\)/) ?? [])[1],
    );
    if (status === 401 || status === 403 || status === 419)
      return "انتهت جلسة العمل أو صلاحية رابط الرفع. أعد المحاولة.";
    return "تعذّر رفع جزء من الملف إلى التخزين. أعد المحاولة.";
  }
  if (
    error instanceof Error &&
    error.message.includes("Uploaded parts are incomplete")
  )
    return "لم تكتمل أجزاء الملف المرفوعة في التخزين. أعد المحاولة.";
  if (error instanceof Error && /failed|network/i.test(error.message))
    return "تعذّر الاتصال أثناء رفع الملف. تحقّق من الاتصال ثم أعد المحاولة.";
  return errorMessage(error);
}

function addFiles(files: FileList | File[]): void {
  const selectedFiles = Array.from(files);
  if (!selectedFiles.length) return;

  for (const file of selectedFiles) {
    const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const problem = validateAttachmentFile(file);

    if (problem === "extension") {
      queue.value.push({
        key,
        file,
        description: descriptionFromFilename(file.name),
        phase: "error",
        error: "امتداد الملف غير مسموح",
        attachmentId: null,
        controller: null,
        retryable: false,
        uploadProgress: 0,
        stage: 0,
      });
      continue;
    }
    if (problem === "size") {
      queue.value.push({
        key,
        file,
        description: descriptionFromFilename(file.name),
        phase: "error",
        error: "حجم الملف يتجاوز الحد الأقصى 10GB",
        attachmentId: null,
        controller: null,
        retryable: false,
        uploadProgress: 0,
        stage: 0,
      });
      continue;
    }

    const row: QueueRow = {
      key,
      file,
      description: descriptionFromFilename(file.name),
      phase: "queued",
      error: null,
      attachmentId: null,
      controller: null,
      uploadProgress: 0,
      stage: 0,
    };
    queue.value.push(row);
    // Register the cancel callback up-front: the queue watcher only
    // creates the store entry afterwards and preserves this callback.
    uploadsStore.upsert({
      key: row.key,
      correspondenceId: props.correspondenceId,
      attachmentId: null,
      fileName: row.file.name,
      description: row.description,
      phase: row.phase,
      stage: row.stage,
      progress: row.uploadProgress,
      cancel: () => cancelRow(row),
    });
  }
}

// A selected file is ready to upload from the browser only once it has
// passed client-side validation and is sitting in the queued phase.
function isReadyToUpload(row: QueueRow): boolean {
  return row.phase === "queued" && validateAttachmentFile(row.file) === null;
}

const queuedRows = computed(() =>
  queue.value.filter((row) => row.phase === "queued"),
);

// The upload button enables as soon as a valid file is selected —
// nothing is preloaded or staged locally beforehand. An invalid
// selection or a leftover error/cancelled/in-progress row blocks it
// until dismissed or retried.
const canStartUpload = computed(
  () => queuedRows.value.length > 0 && queue.value.every(isReadyToUpload),
);

const uploadingAll = ref(false);

// Only pressing the upload button starts uploading, sequentially per
// file (parts within a file upload in parallel, browser-direct to S3).
async function startAllUploads(): Promise<void> {
  if (uploadingAll.value || !canStartUpload.value) return;
  uploadingAll.value = true;
  // From this press on, the whole selected batch belongs in the
  // summary, not just the file currently transferring.
  uploadsStore.setBatchStarted(props.correspondenceId, true);
  try {
    for (const row of [...queuedRows.value]) {
      if (row.phase !== "queued") continue;
      await runUpload(row);
    }
  } finally {
    uploadingAll.value = false;
    uploadsStore.setBatchStarted(props.correspondenceId, false);
  }
}

async function retryRow(row: QueueRow): Promise<void> {
  if (row.phase !== "error" && row.phase !== "cancelled") return;

  // A failed previous attempt is cleared first (its attachment row is
  // deleted), so the retry starts from a clean attachment. An attempt
  // the server still records as uploading is resumed instead: parts
  // already in S3 are skipped and only the missing ones are sent, so
  // a large file does not restart from zero after a late failure.
  if (row.attachmentId !== null) {
    const oldId = row.attachmentId;
    let serverStatus: AttachmentItem["status"] | null =
      (attachments.value ?? []).find((a) => a.id === oldId)?.status ?? null;

    if (serverStatus === null) {
      try {
        serverStatus = (await fetchDirectStatus(oldId)).status;
      } catch (error) {
        const status = (error as { response?: { status?: number } }).response
          ?.status;
        if (status === 404) {
          row.attachmentId = null;
          invalidate();
          row.error = null;
          row.uploadProgress = 0;
          setStage(row, 0);
          row.phase = "queued";
          await runUpload(row);
          return;
        }
      }
    }

    if (serverStatus === "ready") {
      invalidate();
      dismissRow(row.key);
      return;
    }
    if (serverStatus === "processing") {
      row.phase = "processing";
      setStage(row, 4);
      row.uploadProgress = 100;
      invalidate();
      return;
    }

    // Only a terminally failed attachment is discarded. An uploading
    // (or unknown-status) attempt keeps its multipart upload so
    // runUpload resumes with just the missing parts.
    if (serverStatus === "failed") {
      try {
        await api.delete(
          `/api/v1/correspondences/${props.correspondenceId}/attachments/${oldId}`,
        );
      } catch {
        // The fresh attempt still proceeds; stale rows are cleaned up
        // server-side by the upload watchdog.
      }
      row.attachmentId = null;
      invalidate();
    }
  }

  row.error = null;
  row.uploadProgress = 0;
  setStage(row, 0);
  row.phase = "queued";
  await runUpload(row);
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  if (input.files?.length) addFiles(input.files);
  input.value = "";
}

function onDrop(event: DragEvent): void {
  dragOver.value = false;
  if (event.dataTransfer?.files.length) addFiles(event.dataTransfer.files);
}

// Keep the drag state while the pointer moves over child elements.
function onDragLeave(event: DragEvent): void {
  const next = event.relatedTarget as Node | null;
  if (next && (event.currentTarget as HTMLElement).contains(next)) return;
  dragOver.value = false;
}

async function cancelRow(row: QueueRow): Promise<void> {
  const attachmentId = row.attachmentId;
  // Stop the in-flight part uploads first, then ask the backend to
  // abort the multipart upload. The row ends as cancelled either way.
  row.controller?.abort();
  if (attachmentId) {
    try {
      await cancelAttachmentUpload(props.correspondenceId, attachmentId);
    } catch {
      // The server row may already be finished or gone; the local row is
      // removed regardless, and the backend cleans up anything left.
    }
    invalidate();
  }
  row.phase = "cancelled";
  row.error = null;
  if (attachmentId) {
    row.attachmentId = null;
  }
  syncUpload(row);
}
</script>

<template>
  <section class="@container space-y-3" :class="compact && 'space-y-2'">
    <h3 class="font-semibold">
      المرفقات
      <span v-if="totalCount" class="text-sm font-normal text-muted-foreground"
        >({{ totalCount }})</span
      >
    </h3>

    <div
      v-if="sectionActiveItems.length"
      class="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2.5"
      role="status"
      aria-label="عمليات رفع جارية"
    >
      <div class="flex items-center gap-2">
        <Loader2 class="size-4 shrink-0 animate-spin text-primary" />
        <p class="text-sm font-semibold">
          جارٍ رفع المرفقات ({{ sectionActiveItems.length }})
        </p>
      </div>
      <ul class="mt-2 space-y-2.5">
        <li
          v-for="item in sectionActiveItems"
          :key="item.key"
          class="flex items-start gap-2"
        >
          <div class="min-w-0 flex-1">
            <p class="break-words text-xs font-medium">{{ item.fileName }}</p>
            <p class="mt-0.5 text-[11px] text-muted-foreground">
              {{ UPLOAD_STEPS[item.stage] ?? "" }}
              <span v-if="item.phase === 'uploading'" dir="ltr"
                >· {{ item.progress }}%</span
              >
            </p>
            <div class="mt-1 h-1 overflow-hidden rounded-full bg-muted">
              <div
                class="h-full bg-primary transition-all"
                :style="{ width: `${item.progress}%` }"
              />
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            class="size-9 shrink-0"
            :aria-label="`إلغاء رفع ${item.fileName}`"
            title="إلغاء الرفع"
            :disabled="cancellingUploadKey === item.key"
            @click="cancelTrackedUpload(item.key)"
          >
            <X class="size-4 text-destructive" />
          </Button>
        </li>
      </ul>
      <WorkerDownAlert :show="showSectionWorkerAlert" />
      <p
        class="mt-2.5 flex items-start gap-1.5 border-t border-primary/20 pt-2 text-[11px] text-muted-foreground"
      >
        <AlertTriangle class="mt-px size-3.5 shrink-0 text-amber-600" />
        <span v-if="hasSectionBrowserDependentUpload"
          >لا تغلق هذه الصفحة حتى يكتمل الرفع — إغلاقها سيوقف نقل الملفات
          الجارية.</span
        >
        <span v-else-if="hasSectionErrorUpload"
          >تعذّر رفع بعض المرفقات — راجع القائمة لإعادة المحاولة أو الحذف.</span
        >
        <span v-else-if="!showSectionWorkerAlert"
          >اكتمل نقل الملفات — تتم المعالجة الأخيرة على الخادم وستظهر جاهزة عند
          اكتمالها.</span
        >
      </p>
    </div>

    <ul
      v-if="visibleAttachments.length || queue.length"
      class="divide-y rounded-lg border bg-card"
    >
      <li
        v-for="attachment in visibleAttachments"
        :key="attachment.id"
        :class="compact ? 'px-2.5 py-2' : 'px-3 py-2.5'"
      >
        <div
          v-if="editingId === attachment.id"
          class="flex min-w-0 items-center gap-1"
        >
          <Input
            v-model="editingDescription"
            class="min-w-0 flex-1"
            placeholder="وصف المرفق"
            :disabled="updateDescriptionMutation.isPending.value"
            @keyup.enter="saveDescription(attachment)"
            @keyup.escape="cancelEditingDescription"
          />
          <Button
            variant="ghost"
            size="icon"
            class="size-8 shrink-0"
            aria-label="حفظ الوصف"
            :disabled="
              !editingDescription.trim() ||
              updateDescriptionMutation.isPending.value
            "
            @click="saveDescription(attachment)"
          >
            <Loader2
              v-if="updateDescriptionMutation.isPending.value"
              class="size-4 animate-spin"
            />
            <Check v-else class="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            class="size-8 shrink-0"
            aria-label="إلغاء التعديل"
            :disabled="updateDescriptionMutation.isPending.value"
            @click="cancelEditingDescription"
          >
            <X class="size-4" />
          </Button>
        </div>
        <template v-else>
          <div class="flex flex-wrap items-start gap-x-2 gap-y-1">
            <div class="min-w-0 basis-full @md:basis-auto @md:flex-1">
              <p
                class="break-words text-sm"
                :class="
                  attachment.status === 'ready'
                    ? 'font-medium'
                    : 'text-muted-foreground'
                "
                :title="attachment.description"
              >
                {{ attachment.description }}
              </p>
              <p
                class="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground"
                :class="compact && 'text-[11px]'"
              >
                <span
                  v-if="attachment.extension"
                  class="font-medium uppercase"
                  dir="ltr"
                  >{{ attachment.extension }}</span
                >
                <span v-if="attachment.extension" aria-hidden="true">·</span>
                <span v-if="attachment.size_bytes != null" dir="ltr">{{
                  formatBytes(attachment.size_bytes)
                }}</span>
                <span
                  v-if="
                    attachment.status === 'uploading' ||
                    attachment.status === 'processing'
                  "
                  class="inline-flex items-center gap-1"
                >
                  <span aria-hidden="true">·</span>
                  <Loader2 class="size-3.5 animate-spin" />
                  <span dir="ltr">{{ attachment.upload_progress }}%</span>
                  <span>{{ STATUS_LABELS[attachment.status] }}</span>
                </span>
              </p>
              <p
                v-if="
                  attachment.status === 'failed' && attachment.failure_reason
                "
                class="mt-0.5 break-words text-xs text-destructive"
              >
                {{ attachment.failure_reason }}
              </p>
            </div>

            <div
              v-if="
                canEditDescription ||
                attachment.status === 'ready' ||
                attachment.status === 'failed' ||
                canManage
              "
              class="flex w-full shrink-0 items-center justify-end gap-1.5 @md:w-auto @md:justify-start"
            >
              <span
                v-if="attachment.status === 'failed'"
                class="inline-flex shrink-0 items-center rounded-full border border-destructive/40 px-2 py-0.5 text-[11px] font-medium text-destructive"
                :title="attachment.failure_reason ?? undefined"
              >
                {{ STATUS_LABELS[attachment.status] }}
              </span>

              <div
                v-if="
                  canEditDescription ||
                  attachment.status === 'ready' ||
                  canManage
                "
                class="flex shrink-0 items-center gap-0.5"
              >
                <Button
                  v-if="
                    attachment.status === 'ready' &&
                    isInlineableExtension(attachment.extension)
                  "
                  variant="ghost"
                  size="icon"
                  class="size-8 shrink-0"
                  :aria-label="
                    viewingId === attachment.id ? 'جارٍ الفتح' : 'عرض'
                  "
                  :title="viewingId === attachment.id ? 'جارٍ الفتح…' : 'عرض'"
                  :disabled="viewingId === attachment.id"
                  @click="viewAttachment(attachment)"
                >
                  <Loader2
                    v-if="viewingId === attachment.id"
                    class="size-4 animate-spin"
                  />
                  <Eye v-else class="size-4" />
                </Button>
                <Button
                  v-if="attachment.status === 'ready'"
                  variant="ghost"
                  size="icon"
                  class="size-8 shrink-0"
                  :aria-label="
                    downloadingId === attachment.id ? 'جارٍ التنزيل' : 'تنزيل'
                  "
                  :title="
                    downloadingId === attachment.id ? 'جارٍ التنزيل…' : 'تنزيل'
                  "
                  :disabled="downloadingId === attachment.id"
                  @click="downloadAttachment(attachment)"
                >
                  <Loader2
                    v-if="downloadingId === attachment.id"
                    class="size-4 animate-spin"
                  />
                  <Download v-else class="size-4" />
                </Button>
                <Button
                  v-if="canEditDescription"
                  variant="ghost"
                  size="icon"
                  class="size-8 shrink-0"
                  aria-label="تعديل وصف المرفق"
                  title="تعديل الوصف"
                  @click="startEditingDescription(attachment)"
                >
                  <Pencil class="size-4" />
                </Button>
                <Button
                  v-if="canManage"
                  variant="ghost"
                  size="icon"
                  class="size-9 shrink-0"
                  aria-label="حذف المرفق"
                  title="حذف المرفق"
                  :disabled="deleteMutation.isPending.value"
                  @click="deleting = attachment"
                >
                  <Trash2 class="size-4 text-destructive" />
                </Button>
              </div>
            </div>
          </div>
        </template>
        <div
          v-if="
            attachment.status === 'uploading' ||
            attachment.status === 'processing'
          "
          class="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <div
            class="h-full bg-primary transition-all"
            :style="{ width: `${attachment.upload_progress}%` }"
          />
        </div>
      </li>

      <li
        v-for="row in queue"
        :key="row.key"
        :class="compact ? 'px-2.5 py-2' : 'px-3 py-2.5'"
      >
        <div
          v-if="
            (row.phase !== 'queued' || isProcessingRow(row)) &&
            !(
              sectionActiveItems.length &&
              (row.phase === 'uploading' || row.phase === 'processing')
            )
          "
          class="flex items-start gap-2"
        >
          <div class="min-w-0 flex-1">
            <p class="break-all text-sm" dir="ltr" :title="row.file.name">
              {{ row.file.name }}
            </p>
            <p
              class="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground"
              :class="compact && 'text-[11px]'"
            >
              <span
                v-if="attachmentExtension(row.file.name)"
                class="font-medium uppercase"
                dir="ltr"
                >{{ attachmentExtension(row.file.name) }}</span
              >
              <span v-if="attachmentExtension(row.file.name)" aria-hidden="true"
                >·</span
              >
              <span dir="ltr">{{ formatBytes(row.file.size) }}</span>
              <span
                v-if="isProcessingRow(row)"
                class="inline-flex items-center gap-1"
              >
                <span aria-hidden="true">·</span>
                <Loader2 class="size-3.5 animate-spin" />
                <span v-if="serverProgressForRow(row) > 0" dir="ltr"
                  >{{ serverProgressForRow(row) }}%</span
                >
                <span>جاري الرفع</span>
              </span>
              <span
                v-else-if="row.phase === 'uploading'"
                class="inline-flex items-center gap-1"
              >
                <span aria-hidden="true">·</span>
                <Loader2 class="size-3.5 animate-spin" />
                <span dir="ltr">{{ row.uploadProgress }}%</span>
                <span>جارٍ الرفع</span>
              </span>
            </p>
          </div>
          <Button
            v-if="row.phase === 'uploading'"
            variant="ghost"
            size="icon"
            class="size-8 shrink-0"
            aria-label="إلغاء الرفع"
            title="إلغاء الرفع"
            @click="cancelRow(row)"
          >
            <X class="size-4" />
          </Button>
          <Button
            v-else
            variant="ghost"
            size="icon"
            class="size-8 shrink-0"
            aria-label="إغلاق"
            title="إغلاق"
            @click="dismissRow(row.key)"
          >
            <X class="size-4" />
          </Button>
        </div>

        <div
          v-if="row.phase === 'queued' && !isProcessingRow(row)"
          class="flex min-w-0 items-center gap-1"
        >
          <Input
            v-model="row.description"
            class="min-w-0 flex-1"
            placeholder="وصف المرفق"
          />
          <Button
            variant="ghost"
            size="icon"
            class="size-9 shrink-0"
            aria-label="إغلاق"
            title="إغلاق"
            @click="dismissRow(row.key)"
          >
            <X class="size-4" />
          </Button>
        </div>

        <div v-if="row.phase === 'error'" class="mt-2 flex flex-col items-start gap-2 @md:flex-row @md:items-center">
          <p class="min-w-0 flex-1 break-words text-sm text-destructive">
            {{ row.error }}
          </p>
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
        <div
          v-else-if="row.phase === 'cancelled'"
          class="mt-2 flex flex-col items-start gap-2 @md:flex-row @md:items-center"
        >
          <p class="min-w-0 flex-1 text-sm text-muted-foreground">
            تم إلغاء الرفع
          </p>
          <Button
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
      </li>
    </ul>

    <div
      v-else-if="isPending"
      class="flex items-center justify-center gap-2 py-6 text-muted-foreground"
      role="status"
      aria-label="جارٍ تحميل المرفقات"
    >
      <Loader2 class="size-5 animate-spin" />
      <span class="text-sm">جارٍ التحميل…</span>
    </div>

    <p
      v-else-if="!canManage"
      class="rounded-md border border-dashed py-4 text-center text-sm text-muted-foreground"
    >
      لا توجد مرفقات بعد
    </p>

    <div
      v-if="canManage && !isPending && compact"
      class="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-2 transition-colors"
      :class="
        dragOver
          ? 'border-primary bg-primary/10'
          : 'border-muted-foreground/30 hover:border-primary/60'
      "
      @dragover.prevent="dragOver = true"
      @dragenter.prevent="dragOver = true"
      @dragleave="onDragLeave"
      @drop.prevent="onDrop"
    >
      <label
        :for="fileInputId"
        class="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-1 py-1.5 text-xs focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2"
        :class="dragOver ? 'text-primary' : 'text-foreground'"
      >
        <FileUp
          class="size-4 shrink-0"
          :class="dragOver ? 'text-primary' : 'text-muted-foreground'"
        />
        <span class="truncate">{{
          dragOver ? "أفلت الملفات هنا" : "اسحب ملفًا هنا أو انقر لاختياره"
        }}</span>
        <input
          :id="fileInputId"
          type="file"
          multiple
          :accept="ACCEPT_ATTRIBUTE"
          class="sr-only"
          @change="onFileChange"
        />
      </label>
      <Button
        type="button"
        size="sm"
        class="shrink-0"
        :disabled="!canStartUpload || uploadingAll"
        @click="startAllUploads"
      >
        <Upload class="size-4" />
        رفع{{ queuedRows.length ? ` (${queuedRows.length})` : "" }}
      </Button>
    </div>

    <div
      v-if="canManage && !isPending && !compact"
      class="rounded-lg border border-dashed transition-colors"
      :class="
        dragOver
          ? 'border-primary bg-primary/10'
          : 'border-muted-foreground/30 hover:border-primary/60'
      "
      @dragover.prevent="dragOver = true"
      @dragenter.prevent="dragOver = true"
      @dragleave="onDragLeave"
      @drop.prevent="onDrop"
    >
      <label
        :for="fileInputId"
        class="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-t-lg px-4 py-6 text-center focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2"
      >
        <FileUp
          class="size-8"
          :class="dragOver ? 'text-primary' : 'text-muted-foreground'"
        />
        <span class="text-sm font-semibold" :class="dragOver && 'text-primary'">
          {{ dragOver ? "أفلت الملفات هنا" : "اسحب الملفات وأفلتها هنا" }}
        </span>
        <span class="text-xs text-muted-foreground"
          >أو انقر في أي مكان لاختيار الملفات من جهازك</span
        >
        <input
          :id="fileInputId"
          type="file"
          multiple
          :accept="ACCEPT_ATTRIBUTE"
          class="sr-only"
          @change="onFileChange"
        />
      </label>
      <div class="flex flex-wrap items-center gap-2 px-3 pb-3">
        <p class="min-w-0 flex-1 text-xs text-muted-foreground">
          PDF، صور، DWG/DWF، ZIP/RAR/7Z — بحد أقصى 10GB للملف الواحد. اختر
          الملفات ثم اضغط «رفع الملفات» لرفعها مباشرة إلى التخزين.
        </p>
        <Button
          type="button"
          size="sm"
          class="shrink-0"
          :disabled="!canStartUpload || uploadingAll"
          @click="startAllUploads"
        >
          <Upload class="size-4" />
          رفع الملفات{{ queuedRows.length ? ` (${queuedRows.length})` : "" }}
        </Button>
      </div>
    </div>

    <ConfirmDialog
      :open="deleting !== null"
      title="حذف المرفق"
      :message="`سيتم حذف المرفق «${deleting?.description ?? ''}» نهائياً. هل أنت متأكد؟`"
      confirm-label="حذف"
      destructive
      :loading="deleteMutation.isPending.value"
      @update:open="
        (value) => {
          if (!value) deleting = null;
        }
      "
      @confirm="deleting && deleteMutation.mutate(deleting)"
    />
  </section>
</template>
