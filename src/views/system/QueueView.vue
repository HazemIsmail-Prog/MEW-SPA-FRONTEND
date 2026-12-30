<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Activity, AlertTriangle, Loader2, Play, PowerOff, RotateCw, Square, Trash2 } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import Badge from '@/components/ui/badge/Badge.vue'
import Button from '@/components/ui/button/Button.vue'
import Card from '@/components/ui/card/Card.vue'
import Skeleton from '@/components/ui/skeleton/Skeleton.vue'
import { api, errorMessage } from '@/lib/api'
import { formatBytes } from '@/lib/attachments'
import { APP_TIME_ZONE } from '@/lib/utils'
import type { Single } from '@/types/api'

interface QueueStatus {
  running: boolean
  workers: number
  expected_workers: number
  workers_ok: boolean
  connection: string
  pending_jobs: number | null
  reserved_jobs: number | null
  failed_jobs: number | null
  last_restart_at: string | null
  checked_at: string
}

interface WorkerInfo {
  pid: number
  command: string
  started_at: string | null
}

interface ReservedJob {
  id: number
  queue: string
  job: string | null
  attempts: number
  reserved_at: string | null
  age_seconds: number
  stuck: boolean
  attachment_id: number | null
  attachment_description: string | null
}

interface StuckAttachment {
  id: number
  description: string
  original_name: string
  extension: string | null
  size_bytes: number | null
  status: string
  upload_progress: number
  correspondence_id: number
  correspondence_subject: string | null
  updated_at: string | null
  age_minutes: number | null
  reason: string
  reserved_job_id: number | null
}

interface QueueWorkersData {
  workers: WorkerInfo[]
  reserved_jobs: ReservedJob[]
  stuck_attachments: StuckAttachment[]
}

const ATTACHMENT_STATUS_LABELS: Record<string, string> = {
  uploading: 'جارٍ الرفع',
  processing: 'جاري الرفع',
  ready: 'جاهز',
  failed: 'فشل الرفع',
}

const queryClient = useQueryClient()

const statusQuery = useQuery({
  queryKey: ['queue', 'status'],
  queryFn: async () => {
    const { data } = await api.get<Single<QueueStatus>>('/api/v1/queue/status')
    return data.data
  },
  refetchInterval: 5000,
})

const workersQuery = useQuery({
  queryKey: ['queue', 'workers'],
  queryFn: async () => {
    const { data } = await api.get<Single<QueueWorkersData>>('/api/v1/queue/workers')
    return data.data
  },
  refetchInterval: 5000,
})

const status = computed(() => statusQuery.data.value ?? null)
const workers = computed(() => workersQuery.data.value?.workers ?? [])
const reservedJobs = computed(() => workersQuery.data.value?.reserved_jobs ?? [])

// Jobs sitting in the table (waiting + reserved) that cannot move
// while no worker is running.
const pendingWorkCount = computed(
  () => (status.value?.pending_jobs ?? 0) + (status.value?.reserved_jobs ?? 0),
)
const stuckAttachments = computed(() => workersQuery.data.value?.stuck_attachments ?? [])

function invalidateQueue(): void {
  void queryClient.invalidateQueries({ queryKey: ['queue', 'status'] })
  void queryClient.invalidateQueries({ queryKey: ['queue', 'workers'] })
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('en-GB', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatAge(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds} ثانية`
  const minutes = Math.floor(totalSeconds / 60)
  if (minutes < 60) return `${minutes} دقيقة`
  const hours = Math.floor(minutes / 60)
  return `${hours} ساعة`
}

interface ConfirmState {
  title: string
  message: string
  confirmLabel: string
  action: () => void
}

const confirmState = ref<ConfirmState | null>(null)

function askConfirm(state: ConfirmState): void {
  confirmState.value = state
}

const startMutation = useMutation({
  mutationFn: async () => {
    await api.post('/api/v1/queue/start')
  },
  onSuccess: () => {
    toast.success('تم تشغيل عامل الطابور')
  },
  onError: (error) => toast.error(errorMessage(error)),
  onSettled: invalidateQueue,
})

const stopMutation = useMutation({
  mutationFn: async () => {
    await api.post('/api/v1/queue/stop')
  },
  onSuccess: () => {
    toast.success('تم إيقاف عامل الطابور')
  },
  onError: (error) => toast.error(errorMessage(error)),
  onSettled: invalidateQueue,
})

const restartMutation = useMutation({
  mutationFn: async () => {
    await api.post('/api/v1/queue/restart')
  },
  onSuccess: () => {
    toast.success('تمت إعادة تشغيل عامل واحد جديد')
    confirmState.value = null
  },
  onError: (error) => toast.error(errorMessage(error)),
  onSettled: invalidateQueue,
})

const killWorkerMutation = useMutation({
  mutationFn: async (pid: number) => {
    await api.post(`/api/v1/queue/kill/${pid}`)
  },
  onSuccess: () => {
    toast.success('تم إيقاف العامل')
    confirmState.value = null
  },
  onError: (error) => toast.error(errorMessage(error)),
  onSettled: invalidateQueue,
})

const resetAttachmentMutation = useMutation({
  mutationFn: async (attachmentId: number) => {
    await api.post(`/api/v1/queue/attachments/${attachmentId}/restart`)
  },
  onSuccess: () => {
    toast.success('تمت إعادة ضبط المرفق')
    confirmState.value = null
  },
  onError: (error) => toast.error(errorMessage(error)),
  onSettled: invalidateQueue,
})

const resetStuckMutation = useMutation({
  mutationFn: async () => {
    const { data } = await api.post<{ reset_attachments: number[] }>('/api/v1/queue/attachments/reset-stuck')
    return data.reset_attachments
  },
  onSuccess: (resetIds) => {
    toast.success(`تمت إعادة ضبط ${resetIds.length} مرفق عالق`)
    confirmState.value = null
  },
  onError: (error) => toast.error(errorMessage(error)),
  onSettled: invalidateQueue,
})

const restartStuckMutation = useMutation({
  mutationFn: async () => {
    const { data } = await api.post<{ reset_attachments: number[] }>('/api/v1/queue/restart-stuck')
    return data.reset_attachments
  },
  onSuccess: (resetIds) => {
    toast.success(`تمت إعادة ضبط ${resetIds.length} مرفق وتشغيل عامل واحد جديد`)
    confirmState.value = null
  },
  onError: (error) => toast.error(errorMessage(error)),
  onSettled: invalidateQueue,
})

const flushFailedMutation = useMutation({
  mutationFn: async () => {
    await api.post('/api/v1/queue/flush-failed')
  },
  onSuccess: () => {
    toast.success('تم حذف المهام الفاشلة')
    confirmState.value = null
  },
  onError: (error) => toast.error(errorMessage(error)),
  onSettled: invalidateQueue,
})

const busy = computed(
  () =>
    startMutation.isPending.value
    || stopMutation.isPending.value
    || restartMutation.isPending.value
    || killWorkerMutation.isPending.value
    || resetAttachmentMutation.isPending.value
    || resetStuckMutation.isPending.value
    || restartStuckMutation.isPending.value
    || flushFailedMutation.isPending.value,
)

function askKillWorker(worker: WorkerInfo): void {
  askConfirm({
    title: 'إيقاف العامل',
    message: `سيتم إيقاف عامل الطابور ذي الرقم ${worker.pid} فوراً. مهمته الحالية ستعود إلى الطابور وتتم إعادة محاولتها.`,
    confirmLabel: 'إيقاف العامل',
    action: () => killWorkerMutation.mutate(worker.pid),
  })
}

function askResetAttachment(attachment: StuckAttachment): void {
  askConfirm({
    title: 'إعادة ضبط المرفق',
    message: `سيتم حذف مهام المرفق «${attachment.description}» وإلغاء رفع S3 المعلّق ومسح الملفات المؤقتة، فيبدأ الرفع من جديد في صفحة المراسلة. لا يمكن التراجع عن هذا الإجراء.`,
    confirmLabel: 'إعادة ضبط المرفق',
    action: () => resetAttachmentMutation.mutate(attachment.id),
  })
}

function askResetAttachmentById(id: number, description: string | null): void {
  askConfirm({
    title: 'إعادة ضبط المرفق',
    message: `سيتم حذف مهام المرفق «${description ?? `#${id}`}» وإلغاء رفع S3 المعلّق ومسح الملفات المؤقتة، فيبدأ الرفع من جديد في صفحة المراسلة. لا يمكن التراجع عن هذا الإجراء.`,
    confirmLabel: 'إعادة ضبط المرفق',
    action: () => resetAttachmentMutation.mutate(id),
  })
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="عامل الطابور" description="حالة معالج المهام في الخلفية، العمال النشطون، والتحكم بالمرفقات العالقة" />

    <Card class="max-w-5xl">
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="font-semibold">الحالة الحالية</h2>
          <Badge v-if="status" :variant="status.running ? 'success' : 'destructive'">
            {{ status.running ? 'يعمل' : 'متوقف' }}
          </Badge>
        </div>
      </template>

      <div v-if="statusQuery.isPending.value" class="space-y-4">
        <div class="flex items-center gap-4 rounded-lg border p-4">
          <Skeleton class="size-12 shrink-0 rounded-full" />
          <div class="space-y-2">
            <Skeleton class="h-5 w-40" />
            <Skeleton class="h-4 w-56" />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Skeleton v-for="i in 4" :key="i" class="h-20 w-full rounded-lg" />
        </div>
      </div>

      <EmptyState
        v-else-if="statusQuery.isError.value"
        title="تعذّر تحميل حالة العامل"
        message="تحقق من الاتصال بالخادم ثم حاول مرة أخرى."
      >
        <Button variant="outline" size="sm" class="mt-2" @click="statusQuery.refetch()">
          <RotateCw class="size-4" />
          إعادة المحاولة
        </Button>
      </EmptyState>

      <div v-else-if="status" class="space-y-5">
        <div
          class="flex items-center gap-4 rounded-lg border p-4"
          :class="
            status.running
              ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/50 dark:bg-emerald-950/30'
              : 'border-destructive/30 bg-destructive/5'
          "
        >
          <div
            class="flex size-12 shrink-0 items-center justify-center rounded-full"
            :class="
              status.running
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-200'
                : 'bg-destructive/10 text-destructive'
            "
          >
            <Activity v-if="status.running" class="size-6" />
            <PowerOff v-else class="size-6" />
          </div>
          <div class="min-w-0">
            <p class="text-base font-semibold">
              {{ status.running ? 'عامل الطابور يعمل' : 'عامل الطابور متوقف' }}
            </p>
            <p class="text-sm text-muted-foreground">
              {{
                status.running
                  ? 'المهام في الخلفية تتم معالجتها الآن.'
                  : 'لن تتم معالجة المهام في الخلفية حتى يتم تشغيله.'
              }}
            </p>
          </div>
        </div>

        <div
          v-if="status.workers > (status.expected_workers ?? 1)"
          role="alert"
          class="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm"
        >
          <AlertTriangle class="mt-0.5 size-4 shrink-0 text-destructive" />
          <p>
            يوجد {{ status.workers }} عمال نشطون — المتوقع عامل واحد فقط. قد يؤدي تعدد العمال إلى تنفيذ
            المهمة نفسها مرتين. استخدم «إعادة تشغيل عامل واحد» لتوحيدهم في عامل واحد جديد.
          </p>
        </div>

        <div
          v-if="status.workers === 0 && pendingWorkCount > 0"
          role="alert"
          class="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm"
        >
          <AlertTriangle class="size-4 shrink-0 text-destructive" />
          <p class="min-w-0 flex-1">
            يوجد {{ pendingWorkCount }} مهمة في الطابور والعامل متوقف — لن تكتمل هذه المهام حتى يتم
            تشغيل العامل.
          </p>
          <Button size="sm" class="min-h-11 shrink-0" :disabled="busy" @click="startMutation.mutate()">
            <Loader2 v-if="startMutation.isPending.value" class="size-4 animate-spin" />
            <Play v-else class="size-4" />
            تشغيل العامل
          </Button>
        </div>

        <dl class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="rounded-lg border bg-muted/30 p-3">
            <dt class="text-xs text-muted-foreground">عدد العمال</dt>
            <dd class="mt-1 text-lg font-semibold tabular-nums" :class="!status.workers_ok && status.running ? 'text-destructive' : undefined">
              {{ status.workers }}
            </dd>
          </div>
          <div class="rounded-lg border bg-muted/30 p-3">
            <dt class="text-xs text-muted-foreground">مهام في الانتظار</dt>
            <dd class="mt-1 text-lg font-semibold tabular-nums">{{ status.pending_jobs ?? '—' }}</dd>
          </div>
          <div class="rounded-lg border bg-muted/30 p-3">
            <dt class="text-xs text-muted-foreground">مهام قيد التنفيذ</dt>
            <dd class="mt-1 text-lg font-semibold tabular-nums">{{ status.reserved_jobs ?? '—' }}</dd>
          </div>
          <div class="rounded-lg border bg-muted/30 p-3">
            <dt class="text-xs text-muted-foreground">مهام فاشلة</dt>
            <dd
              class="mt-1 text-lg font-semibold tabular-nums"
              :class="(status.failed_jobs ?? 0) > 0 ? 'text-destructive' : undefined"
            >
              {{ status.failed_jobs ?? '—' }}
            </dd>
          </div>
        </dl>

        <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>آخر إعادة تشغيل: {{ formatDateTime(status.last_restart_at) }}</span>
          <span>الاتصال: <span dir="ltr">{{ status.connection }}</span></span>
          <span>آخر فحص: {{ formatDateTime(status.checked_at) }}</span>
        </div>
      </div>

      <template #footer>
        <div class="flex flex-wrap items-center gap-2">
          <Button :disabled="busy || status?.running === true" @click="startMutation.mutate()">
            <Loader2 v-if="startMutation.isPending.value" class="size-4 animate-spin" />
            <Play v-else class="size-4" />
            تشغيل العامل
          </Button>
          <Button
            variant="outline"
            :disabled="busy || !status?.running"
            @click="askConfirm({
              title: 'إعادة تشغيل عامل واحد',
              message: `سيتم إيقاف كل العمال الحاليين (${status?.workers ?? 0}) وتشغيل عامل واحد جديد فقط. المهمة الجارية ستعود إلى الطابور وتتم إعادة محاولتها.`,
              confirmLabel: 'إعادة التشغيل',
              action: () => restartMutation.mutate(),
            })"
          >
            <Loader2 v-if="restartMutation.isPending.value" class="size-4 animate-spin" />
            <RotateCw v-else class="size-4" />
            إعادة تشغيل عامل واحد
          </Button>
          <Button
            variant="outline"
            class="text-destructive hover:text-destructive"
            :disabled="busy || status?.running !== true"
            @click="stopMutation.mutate()"
          >
            <Loader2 v-if="stopMutation.isPending.value" class="size-4 animate-spin" />
            <Square v-else class="size-4" />
            إيقاف العامل
          </Button>
          <Button
            variant="outline"
            class="text-destructive hover:text-destructive"
            :disabled="busy || !status || !status.failed_jobs"
            @click="askConfirm({
              title: 'حذف المهام الفاشلة',
              message: `سيتم حذف ${status?.failed_jobs ?? 0} مهمة فاشلة نهائياً. هل أنت متأكد؟`,
              confirmLabel: 'حذف',
              action: () => flushFailedMutation.mutate(),
            })"
          >
            <Loader2 v-if="flushFailedMutation.isPending.value" class="size-4 animate-spin" />
            <Trash2 v-else class="size-4" />
            حذف المهام الفاشلة{{ status?.failed_jobs ? ` (${status.failed_jobs})` : '' }}
          </Button>
        </div>
      </template>
    </Card>

    <div class="grid max-w-5xl items-start gap-5 xl:grid-cols-2">
      <Card>
        <template #header>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-semibold">العمال النشطون</h2>
            <Badge variant="secondary">{{ workers.length }}</Badge>
          </div>
        </template>

        <div v-if="workersQuery.isPending.value" class="space-y-2">
          <Skeleton class="h-14 w-full" />
          <Skeleton class="h-14 w-full" />
        </div>

        <p v-else-if="!workers.length" class="text-sm text-muted-foreground">
          لا يوجد عمال نشطون حالياً.
        </p>

        <ul v-else class="divide-y">
          <li v-for="worker in workers" :key="worker.pid" class="flex items-center gap-3 py-3">
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium">
                العامل <span dir="ltr" class="tabular-nums">#{{ worker.pid }}</span>
              </p>
              <p class="mt-0.5 truncate text-xs text-muted-foreground" dir="ltr" style="text-align: left" :title="worker.command">
                {{ worker.command }}
              </p>
              <p class="mt-0.5 text-xs text-muted-foreground">
                بدأ في: {{ formatDateTime(worker.started_at) }}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              class="shrink-0 text-destructive hover:text-destructive"
              :disabled="busy"
              @click="askKillWorker(worker)"
            >
              <Square class="size-4" />
              إيقاف العامل
            </Button>
          </li>
        </ul>
      </Card>

      <Card>
        <template #header>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-semibold">مهام قيد التنفيذ الآن</h2>
            <Badge variant="secondary">{{ reservedJobs.length }}</Badge>
          </div>
        </template>

        <div v-if="workersQuery.isPending.value" class="space-y-2">
          <Skeleton class="h-14 w-full" />
        </div>

        <p v-else-if="!reservedJobs.length" class="text-sm text-muted-foreground">
          لا توجد مهام محجوزة للتنفيذ حالياً.
        </p>

        <ul v-else class="divide-y">
          <li v-for="job in reservedJobs" :key="job.id" class="py-3">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-medium" dir="ltr">{{ job.job ?? '—' }}</span>
              <Badge v-if="job.stuck" variant="destructive">عالقة</Badge>
              <Badge v-else variant="secondary">جارية</Badge>
              <span class="text-xs text-muted-foreground">
                منذ {{ formatAge(job.age_seconds) }} · المحاولات {{ job.attempts }}
              </span>
            </div>
            <p class="mt-1 break-words text-xs text-muted-foreground">
              <template v-if="job.attachment_id !== null">
                المرفق: {{ job.attachment_description ?? `#${job.attachment_id}` }}
              </template>
              <template v-else>
                الطابور: <span dir="ltr">{{ job.queue }}</span>
              </template>
            </p>
            <Button
              v-if="job.attachment_id !== null && job.stuck"
              variant="outline"
              size="sm"
              class="mt-2 text-destructive hover:text-destructive"
              :disabled="busy"
              @click="askResetAttachmentById(job.attachment_id, job.attachment_description)"
            >
              <RotateCw class="size-4" />
              إعادة ضبط المرفق العالق
            </Button>
          </li>
        </ul>
      </Card>
    </div>

    <Card class="max-w-5xl">
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="font-semibold">
            المرفقات العالقة أثناء الرفع
            <span v-if="stuckAttachments.length" class="text-sm font-normal text-muted-foreground">({{ stuckAttachments.length }})</span>
          </h2>
          <div class="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              :disabled="busy || !stuckAttachments.length"
              @click="askConfirm({
                title: 'إعادة ضبط المرفقات العالقة',
                message: `سيتم إعادة ضبط ${stuckAttachments.length} مرفق عالق: حذف مهامه المعلقة وإلغاء رفع S3 ومسح الملفات المؤقتة، لبدء الرفع من جديد في صفحة المراسلة. لا يمكن التراجع عن هذا الإجراء.`,
                confirmLabel: 'إعادة ضبط الكل',
                action: () => resetStuckMutation.mutate(),
              })"
            >
              <RotateCw class="size-4" />
              إعادة ضبط الكل
            </Button>
            <Button
              variant="destructive"
              size="sm"
              :disabled="busy || !status?.running"
              @click="askConfirm({
                title: 'إعادة ضبط العالقة وإعادة تشغيل العامل',
                message: `سيتم إعادة ضبط ${stuckAttachments.length} مرفق عالق، وإيقاف كل العمال الحاليين (${status?.workers ?? 0}) وتشغيل عامل واحد جديد فقط. هذا الإجراء لا يمكن التراجع عنه.`,
                confirmLabel: 'تنفيذ',
                action: () => restartStuckMutation.mutate(),
              })"
            >
              <Loader2 v-if="restartStuckMutation.isPending.value" class="size-4 animate-spin" />
              <RotateCw v-else class="size-4" />
              ضبط العالقة + عامل جديد
            </Button>
          </div>
        </div>
      </template>

      <div v-if="workersQuery.isPending.value" class="space-y-2">
        <Skeleton class="h-16 w-full" />
        <Skeleton class="h-16 w-full" />
      </div>

      <p v-else-if="!stuckAttachments.length" class="text-sm text-muted-foreground">
        لا توجد مرفقات عالقة — كل عمليات الرفع الجارية محدثة خلال آخر 15 دقيقة.
      </p>

      <ul v-else class="divide-y">
        <li v-for="attachment in stuckAttachments" :key="attachment.id" class="flex items-start gap-3 py-3">
          <div class="min-w-0 flex-1">
            <p class="break-words text-sm font-medium" :title="attachment.description">
              {{ attachment.description }}
            </p>
            <p class="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
              <span>{{ attachment.correspondence_subject ?? `مراسلة #${attachment.correspondence_id}` }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ ATTACHMENT_STATUS_LABELS[attachment.status] ?? attachment.status }}</span>
              <span aria-hidden="true">·</span>
              <span dir="ltr">{{ attachment.upload_progress }}%</span>
              <span v-if="attachment.size_bytes !== null" aria-hidden="true">·</span>
              <span v-if="attachment.size_bytes !== null" dir="ltr">{{ formatBytes(attachment.size_bytes) }}</span>
              <span v-if="attachment.extension" aria-hidden="true">·</span>
              <span v-if="attachment.extension" class="uppercase" dir="ltr">{{ attachment.extension }}</span>
            </p>
            <p class="mt-0.5 text-xs" :class="attachment.reason === 'reserved_job' ? 'text-destructive' : 'text-muted-foreground'">
              <template v-if="attachment.reason === 'reserved_job'">
                مهمة محجوزة عالقة منذ أكثر من 10 دقائق
              </template>
              <template v-else>
                لا نشاط منذ {{ attachment.age_minutes !== null ? formatAge(attachment.age_minutes * 60) : '—' }}
              </template>
              · آخر تحديث {{ formatDateTime(attachment.updated_at) }}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            class="shrink-0 text-destructive hover:text-destructive"
            :disabled="busy"
            @click="askResetAttachment(attachment)"
          >
            <RotateCw class="size-4" />
            إعادة ضبط وبدء من جديد
          </Button>
        </li>
      </ul>
    </Card>

    <ConfirmDialog
      :open="confirmState !== null"
      :title="confirmState?.title ?? ''"
      :message="confirmState?.message ?? ''"
      :confirm-label="confirmState?.confirmLabel ?? 'تأكيد'"
      destructive
      :loading="busy"
      @update:open="(value) => { if (!value) confirmState = null }"
      @confirm="confirmState?.action()"
    />
  </div>
</template>
