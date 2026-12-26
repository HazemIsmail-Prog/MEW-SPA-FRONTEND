<script setup lang="ts">
import { useInfiniteQuery } from '@tanstack/vue-query'
import { AlertTriangle, ChevronLeft, Eye, Link2, Search } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import InfiniteScrollSentinel from '@/components/common/InfiniteScrollSentinel.vue'
import Badge from '@/components/ui/badge/Badge.vue'
import { buttonVariants } from '@/components/ui/button/buttonVariants'
import Input from '@/components/ui/input/Input.vue'
import Skeleton from '@/components/ui/skeleton/Skeleton.vue'
import Tooltip from '@/components/ui/tooltip/Tooltip.vue'
import { api } from '@/lib/api'
import { debounce, formatDate } from '@/lib/utils'
import type { CorrespondenceItem, Paginated } from '@/types/api'

const props = defineProps<{
  parentId: number | null
  depth: number
  selectedId: number | null
}>()

const emit = defineEmits<{ select: [correspondence: CorrespondenceItem] }>()

const searchInput = ref('')
const debouncedSearch = ref('')

watch(
  searchInput,
  debounce(() => {
    debouncedSearch.value = searchInput.value.trim()
  }, 400),
)

const query = useInfiniteQuery({
  queryKey: computed(() => ['correspondence-thread', props.parentId, debouncedSearch.value]),
  queryFn: async ({ pageParam = 1 }) => {
    const params: Record<string, unknown> = { per_page: 30, page: pageParam, orderBy: 'created_at' }

    if (props.parentId === null) {
      params.roots_only = 1
      // At init the roots column only lists documents with children;
      // searching still finds leaf roots.
      if (!debouncedSearch.value) {
        params.has_children = 1
      }
    } else {
      params.parent_id = props.parentId
    }

    if (debouncedSearch.value) {
      params.search = debouncedSearch.value
    }

    const { data } = await api.get<Paginated<CorrespondenceItem>>('/api/v1/correspondences', { params })
    return data
  },
  initialPageParam: 1,
  getNextPageParam: (lastPage) =>
    lastPage.meta.current_page < lastPage.meta.last_page ? lastPage.meta.current_page + 1 : undefined,
})

const correspondences = computed(() => query.data.value?.pages.flatMap((page) => page.data) ?? [])
const total = computed(() => query.data.value?.pages[0]?.meta.total)
const heading = computed(() => (props.depth === 0 ? 'المراسلات الجذرية' : 'المراسلات الأبناء'))
const emptyMessage = computed(() =>
  debouncedSearch.value
    ? 'لا توجد نتائج مطابقة للبحث'
    : props.parentId === null
      ? 'لا توجد مراسلات جذرية بعد'
      : 'لا توجد مراسلات ابنة لهذه المراسلة',
)

function partyName(correspondence: CorrespondenceItem): string | null {
  return correspondence.type === 'incoming'
    ? (correspondence.sender?.name ?? (correspondence.from_id ? `#${correspondence.from_id}` : null))
    : (correspondence.receiver?.name ?? (correspondence.to_id ? `#${correspondence.to_id}` : null))
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col overflow-hidden">
    <div class="space-y-2 border-b p-3">
      <div class="flex items-center justify-between gap-2">
        <h3 class="font-semibold">{{ heading }}</h3>
        <span v-if="total !== undefined" class="text-xs text-muted-foreground">عدد السجلات: {{ total }}</span>
      </div>
      <div class="relative">
        <Search class="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input v-model="searchInput" class="ps-8" placeholder="بحث في هذا العمود…" aria-label="بحث في هذا العمود" />
      </div>
    </div>

    <div class="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-2">
      <div v-if="query.isPending.value" class="space-y-2">
        <Skeleton class="h-24 w-full" />
        <Skeleton class="h-24 w-full" />
        <Skeleton class="h-24 w-full" />
      </div>

      <p v-else-if="query.isError.value" class="rounded-md border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
        تعذّر تحميل المراسلات
      </p>

      <p v-else-if="correspondences.length === 0" class="rounded-md border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
        {{ emptyMessage }}
      </p>

      <div v-for="correspondence in correspondences" :key="correspondence.id" class="flex items-stretch gap-1.5">
        <button
          type="button"
          class="min-w-0 flex-1 rounded-lg border px-3 py-2.5 text-start transition-colors"
          :class="[
            correspondence.type === 'outgoing' ? 'border-s-4 border-s-emerald-500' : 'border-s-4 border-s-primary',
            selectedId === correspondence.id ? 'bg-primary/10 ring-1 ring-primary' : 'hover:bg-accent',
          ]"
          @click="emit('select', correspondence)"
        >
          <span class="block space-y-1">
            <span class="block break-words whitespace-pre-line text-sm font-medium">{{ correspondence.title }}</span>
            <span v-if="partyName(correspondence)" class="block truncate text-xs text-muted-foreground">
              {{ partyName(correspondence) }}
            </span>
            <span class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              <span v-if="correspondence.ref_no">إشارة: {{ correspondence.ref_no }}</span>
              <span v-if="correspondence.ref_date">{{ formatDate(correspondence.ref_date) }}</span>
            </span>
            <span class="flex flex-wrap items-center gap-1.5 pt-0.5">
              <Badge :variant="correspondence.type === 'incoming' ? 'default' : 'success'">
                {{ correspondence.type === 'incoming' ? 'وارد' : 'صادر' }}
              </Badge>
              <Badge v-if="correspondence.alertable" variant="destructive" class="animate-pulse">
                <AlertTriangle class="size-3" />
                تنبيه متابعة
              </Badge>
              <span
                v-if="(correspondence.children_count ?? 0) > 0"
                class="inline-flex items-center gap-1 text-xs text-muted-foreground"
              >
                <Link2 class="size-3.5" />
                الأبناء ({{ correspondence.children_count }})
                <ChevronLeft class="size-3.5" />
              </span>
              <span
                v-else-if="correspondence.steps_progress && correspondence.steps_progress.total > 0"
                class="text-xs text-muted-foreground"
              >
                {{ correspondence.steps_progress.completed }} منجز من {{ correspondence.steps_progress.total }}
              </span>
            </span>
          </span>
        </button>

        <Tooltip text="التفاصيل">
          <RouterLink
            :to="{ name: 'correspondence-details', params: { id: correspondence.id } }"
            target="_blank"
            rel="noopener"
            :class="buttonVariants({ variant: 'outline', size: 'icon' })"
            aria-label="التفاصيل"
          >
            <Eye class="size-4" />
          </RouterLink>
        </Tooltip>
      </div>

      <InfiniteScrollSentinel
        v-if="correspondences.length > 0"
        :has-next-page="query.hasNextPage.value"
        :is-fetching-next-page="query.isFetchingNextPage.value"
        :item-count="correspondences.length"
        finished-label="تم تحميل جميع المراسلات"
        @load-more="query.fetchNextPage()"
      />
    </div>
  </div>
</template>
