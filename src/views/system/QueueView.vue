<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Activity, Loader2, Play, PowerOff, RotateCw, Square, Trash2 } from 'lucide-vue-next'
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
import { APP_TIME_ZONE } from '@/lib/utils'
import type { Single } from '@/types/api'

interface QueueStatus {
  running: boolean
  workers: number
  connection: string
  pending_jobs: number | null
  failed_jobs: number | null
  last_restart_at: string | null
  checked_at: string
}

const queryClient = useQueryClient()

const statusQuery = useQuery({
  queryKey: ['queue', 'status'],
  queryFn: async () => {
    const { data } = await api.get<Single<QueueStatus>>('/api/v1/queue/status')
    return data.data
  },
})

const status = computed(() => statusQuery.data.value ?? null)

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

const startMutation = useMutation({
  mutationFn: async () => {
    await api.post('/api/v1/queue/start')
  },
  onSuccess: () => {
    toast.success('تم تشغيل عامل الطابور')
  },
  onError: (error) => toast.error(errorMessage(error)),
  onSettled: () => void queryClient.invalidateQueries({ queryKey: ['queue', 'status'] }),
})

const stopMutation = useMutation({
  mutationFn: async () => {
    await api.post('/api/v1/queue/stop')
  },
  onSuccess: () => {
    toast.success('تم إيقاف عامل الطابور')
  },
  onError: (error) => toast.error(errorMessage(error)),
  onSettled: () => void queryClient.invalidateQueries({ queryKey: ['queue', 'status'] }),
})

const flushConfirmOpen = ref(false)

const flushFailedMutation = useMutation({
  mutationFn: async () => {
    await api.post('/api/v1/queue/flush-failed')
  },
  onSuccess: () => {
    toast.success('تم حذف المهام الفاشلة')
  },
  onError: (error) => toast.error(errorMessage(error)),
  onSettled: () => void queryClient.invalidateQueries({ queryKey: ['queue', 'status'] }),
})

const busy = computed(
  () =>
    startMutation.isPending.value
    || stopMutation.isPending.value
    || flushFailedMutation.isPending.value,
)
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="عامل الطابور" description="حالة معالج المهام في الخلفية وتشغيله أو إيقافه" />

    <Card class="max-w-3xl">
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

        <dl class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="rounded-lg border bg-muted/30 p-3">
            <dt class="text-xs text-muted-foreground">عدد العمال</dt>
            <dd class="mt-1 text-lg font-semibold tabular-nums">{{ status.workers }}</dd>
          </div>
          <div class="rounded-lg border bg-muted/30 p-3">
            <dt class="text-xs text-muted-foreground">مهام في الانتظار</dt>
            <dd class="mt-1 text-lg font-semibold tabular-nums">{{ status.pending_jobs ?? '—' }}</dd>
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
          <div class="rounded-lg border bg-muted/30 p-3">
            <dt class="text-xs text-muted-foreground">آخر إعادة تشغيل</dt>
            <dd class="mt-1 text-sm font-medium">{{ formatDateTime(status.last_restart_at) }}</dd>
          </div>
        </dl>

        <p class="text-xs text-muted-foreground">
          آخر فحص: {{ formatDateTime(status.checked_at) }}
        </p>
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
            @click="flushConfirmOpen = true"
          >
            <Loader2 v-if="flushFailedMutation.isPending.value" class="size-4 animate-spin" />
            <Trash2 v-else class="size-4" />
            حذف المهام الفاشلة{{ status?.failed_jobs ? ` (${status.failed_jobs})` : '' }}
          </Button>
        </div>
      </template>
    </Card>

    <ConfirmDialog
      :open="flushConfirmOpen"
      title="حذف المهام الفاشلة"
      :message="`سيتم حذف ${status?.failed_jobs ?? 0} مهمة فاشلة نهائياً. هل أنت متأكد؟`"
      confirm-label="حذف"
      destructive
      :loading="flushFailedMutation.isPending.value"
      @update:open="(value) => { if (!value) flushConfirmOpen = false }"
      @confirm="flushFailedMutation.mutate()"
    />
  </div>
</template>
