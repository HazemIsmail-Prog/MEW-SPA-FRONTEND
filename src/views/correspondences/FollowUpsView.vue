<script setup lang="ts">
import { useInfiniteQuery, useQueryClient } from '@tanstack/vue-query'
import { computed } from 'vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InfiniteScrollSentinel from '@/components/common/InfiniteScrollSentinel.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import Card from '@/components/ui/card/Card.vue'
import Skeleton from '@/components/ui/skeleton/Skeleton.vue'
import { api } from '@/lib/api'
import { useProjectOptions, useUserOptions } from '@/queries/options'
import { useAuthStore } from '@/stores/auth'
import CorrespondenceCardContent from './CorrespondenceCardContent.vue'
import type { CorrespondenceCardData, CorrespondenceItem, Paginated } from '@/types/api'

const auth = useAuthStore()
const queryClient = useQueryClient()
const projectOptions = useProjectOptions()
const userOptions = useUserOptions()

const projectNameById = computed(() => {
  const map = new Map<number, string>()
  for (const option of projectOptions.data.value ?? []) map.set(option.id, option.name)
  return map
})

const followerNameById = computed(() => {
  const map = new Map<number, string>()
  for (const option of userOptions.data.value ?? []) map.set(option.id, option.name)
  return map
})

function cardData(correspondence: CorrespondenceItem): CorrespondenceCardData {
  return {
    title: correspondence.title,
    type: correspondence.type,
    partyName:
      correspondence.type === 'incoming'
        ? (correspondence.sender?.name ?? (correspondence.from_id ? `#${correspondence.from_id}` : null))
        : (correspondence.receiver?.name ?? (correspondence.to_id ? `#${correspondence.to_id}` : null)),
    partyId: correspondence.type === 'incoming' ? correspondence.from_id : correspondence.to_id,
    projectNames: correspondence.project_ids.map(
      (projectId) => projectNameById.value.get(projectId) ?? `#${projectId}`,
    ),
    refNo: correspondence.ref_no,
    refDate: correspondence.ref_date,
    partyRefNo: correspondence.party_ref_no,
    partyRefDate: correspondence.party_ref_date,
    followerNames: correspondence.follow_ids.map(
      (followerId) => followerNameById.value.get(followerId) ?? `#${followerId}`,
    ),
    alertable: correspondence.alertable,
    incompleteAttachmentsCount: Number(correspondence.incomplete_attachments_count ?? 0),
    pendingSteps: correspondence.uncompleted_steps ?? [],
    stepsProgress: correspondence.steps_progress,
  }
}

const userId = computed(() => auth.user?.id ?? null)

const { data: correspondences, isPending, isError, hasNextPage, isFetchingNextPage, fetchNextPage } =
  useInfiniteQuery({
    queryKey: computed(() => ['follow-ups', userId.value]),
    queryFn: async ({ pageParam = 1 }) => {
      const { data } = await api.get<Paginated<CorrespondenceItem>>('/api/v1/correspondences', {
        params: {
          follower_ids: [userId.value],
          statuses: ['pending'],
          per_page: 30,
          page: pageParam,
          orderBy: 'created_at',
        },
      })
      return data
    },
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.meta.current_page < lastPage.meta.last_page ? lastPage.meta.current_page + 1 : undefined,
    // Keep polling while any visible card has uncompleted attachments
    // so its badge clears by itself once they finish on the server.
    refetchInterval: (query) => {
      const pages = query.state.data?.pages ?? []
      const hasIncomplete = pages.some((page) =>
        page.data.some(
          (item) =>
            Number(item.incomplete_attachments_count ?? 0) > 0 ||
            (item.children ?? []).some(
              (child) => Number(child.incomplete_attachments_count ?? 0) > 0,
            ),
        ),
      )
      return hasIncomplete ? 5000 : false
    },
    enabled: computed(() => userId.value !== null),
  })

const items = computed(() => correspondences.value?.pages.flatMap((page) => page.data) ?? [])
const total = computed(() => correspondences.value?.pages[0]?.meta.total)
const headerDescription = computed(() => {
  const base = 'المراسلات غير المنجزة المسندة إليك لمتابعتها'
  return total.value === undefined ? base : `${base} — عدد السجلات: ${total.value}`
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="المتابعة" :description="headerDescription" />

    <div v-if="isPending" class="grid gap-4">
      <Skeleton v-for="i in 3" :key="i" class="h-64 w-full justify-self-start sm:w-2/3" />
    </div>

    <EmptyState
      v-else-if="isError"
      title="تعذّر تحميل قائمة المتابعة"
      message="تحقق من الاتصال بالخادم ثم حاول مرة أخرى."
      :retry="() => queryClient.invalidateQueries()"
    />
    <EmptyState
      v-else-if="items.length === 0"
      title="لا توجد مراسلات قيد المتابعة"
      message="لا توجد مراسلات غير منجزة مسندة إليك حالياً."
    />

    <div v-else class="grid gap-4">
      <div
        v-for="correspondence in items"
        :key="correspondence.id"
        :class="
          correspondence.type === 'outgoing'
            ? 'flex w-full flex-wrap items-center gap-2'
            : 'flex w-full flex-row-reverse flex-wrap items-center gap-2'
        "
      >
        <Card
          :class="
            correspondence.type === 'outgoing'
              ? 'w-full flex-none border-2 border-emerald-500 transition-shadow hover:shadow-md sm:w-2/3'
              : 'w-full flex-none border-2 border-primary transition-shadow hover:shadow-md sm:w-2/3'
          "
        >
          <CorrespondenceCardContent :data="cardData(correspondence)" />
        </Card>
      </div>
    </div>

    <InfiniteScrollSentinel
      v-if="items.length > 0"
      :has-next-page="hasNextPage"
      :is-fetching-next-page="isFetchingNextPage"
      :item-count="items.length"
      finished-label="تم تحميل جميع المراسلات"
      @load-more="fetchNextPage()"
    />
  </div>
</template>
