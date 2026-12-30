import { useQuery } from '@tanstack/vue-query'
import { computed, onBeforeUnmount, onMounted, ref, type ComputedRef } from 'vue'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import type { TrackedUpload } from '@/stores/uploads'

/**
 * Detects verification items that can never finish because no queue
 * worker is running. Primary signal: the queue status endpoint
 * reports workers=0 while jobs are waiting/reserved. Fallback for
 * users who cannot read that endpoint: verification normally takes
 * seconds, so a minute in processing with no status data almost
 * certainly means no worker is consuming the job.
 */
export function useWorkerDownAlert(processingItems: ComputedRef<TrackedUpload[]>) {
  const auth = useAuthStore()

  const queueStatusQuery = useQuery({
    queryKey: ['queue', 'status'],
    queryFn: async () => {
      const { data } = await api.get<{ data: { workers: number; pending_jobs: number | null; reserved_jobs: number | null } }>(
        '/api/v1/queue/status',
      )
      return data.data
    },
    enabled: computed(() => processingItems.value.length > 0 && auth.hasPermission('queue.restart')),
    refetchInterval: 5000,
  })

  const workerDown = computed(() => {
    const queueStatus = queueStatusQuery.data.value
    return (
      !!queueStatus &&
      queueStatus.workers === 0 &&
      (queueStatus.pending_jobs ?? 0) + (queueStatus.reserved_jobs ?? 0) > 0
    )
  })

  const now = ref(Date.now())
  let clockTimer: ReturnType<typeof setInterval> | null = null

  onMounted(() => {
    clockTimer = setInterval(() => {
      now.value = Date.now()
    }, 5000)
  })

  onBeforeUnmount(() => {
    if (clockTimer !== null) clearInterval(clockTimer)
  })

  const verificationStuckTooLong = computed(
    () =>
      !queueStatusQuery.data.value &&
      processingItems.value.some(
        (item) => item.processingSince !== null && now.value - item.processingSince > 60_000,
      ),
  )

  const showWorkerAlert = computed(
    () => processingItems.value.length > 0 && (workerDown.value || verificationStuckTooLong.value),
  )

  return { showWorkerAlert }
}
