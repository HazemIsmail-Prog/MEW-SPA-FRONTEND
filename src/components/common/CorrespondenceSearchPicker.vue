<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { AlignLeft, Building2, GitBranch, Hash, Plus, Search } from 'lucide-vue-next'
import Badge from '@/components/ui/badge/Badge.vue'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { api } from '@/lib/api'
import { cn, debounce, formatDate } from '@/lib/utils'
import type { CorrespondenceOption, Option, Single } from '@/types/api'

const props = withDefaults(
  defineProps<{
    placeholder?: string
    excludeIds?: number[]
    endpointParams?: Record<string, string | number | undefined>
    disabled?: boolean
  }>(),
  { placeholder: 'إضافة مراسلة موجود…', excludeIds: () => [], endpointParams: () => ({}) },
)

const emit = defineEmits<{ add: [option: Option] }>()

const open = ref(false)
const query = ref('')
const debouncedQuery = ref('')
const activeIndex = ref(0)
const searchInputRef = ref<HTMLInputElement | null>(null)
const listRef = ref<HTMLElement | null>(null)

watch(
  query,
  debounce((value: string) => {
    debouncedQuery.value = value
  }, 300),
)

const { data: rawResults, isPending } = useQuery({
  queryKey: computed(() => ['correspondences-search', debouncedQuery.value, JSON.stringify(props.endpointParams)]),
  queryFn: async () => {
    const params: Record<string, string | number | undefined> = {
      search: debouncedQuery.value.trim() || undefined,
      ...props.endpointParams,
    }
    Object.keys(params).forEach((key) => {
      if (params[key] === undefined) delete params[key]
    })
    const { data } = await api.get<Single<CorrespondenceOption[]>>('/api/v1/options/correspondences', { params })
    return data.data
  },
  enabled: open,
})

const results = computed(() =>
  (rawResults.value ?? []).filter((option) => !props.excludeIds.includes(option.id)),
)

const activeOption = computed(() => results.value[activeIndex.value] ?? null)

watch(results, () => {
  activeIndex.value = 0
})

watch(open, (isOpen) => {
  if (isOpen) {
    query.value = ''
    debouncedQuery.value = ''
    activeIndex.value = 0
    void nextTick(() => searchInputRef.value?.focus())
  }
})

function selectOption(option: Option): void {
  emit('add', option)
  query.value = ''
  debouncedQuery.value = ''
  activeIndex.value = 0
  void nextTick(() => searchInputRef.value?.focus())
}

function scrollActiveIntoView(): void {
  void nextTick(() => {
    listRef.value?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  })
}

function onSearchKeydown(event: KeyboardEvent): void {
  const list = results.value ?? []
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (list.length === 0) return
    const delta = event.key === 'ArrowDown' ? 1 : -1
    activeIndex.value = (activeIndex.value + delta + list.length) % list.length
    scrollActiveIntoView()
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const option = list[activeIndex.value]
    if (option) selectOption(option)
  }
}

function optionDate(option: CorrespondenceOption): string | null {
  return option.ref_date ?? option.created_at ?? null
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        :disabled="props.disabled"
        class="flex h-9 w-full items-center gap-2 whitespace-nowrap rounded-md border border-dashed border-input bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm transition-colors hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus class="size-4 shrink-0" />
        <span class="truncate">{{ props.placeholder }}</span>
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        align="start"
        :side-offset="4"
        class="z-[60] w-[min(46rem,calc(100vw-2rem))] rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
      >
        <div class="flex">
          <div class="min-w-0 flex-1">
            <div class="relative mb-1">
              <Search class="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                ref="searchInputRef"
                v-model="query"
                type="text"
                placeholder="بحث بعنوان المراسلة أو إشارته…"
                class="flex h-9 w-full rounded-md border border-input bg-background py-1 pe-3 ps-9 text-start text-sm shadow-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                @keydown="onSearchKeydown"
              />
            </div>

            <div ref="listRef" class="max-h-80 overflow-y-auto">
              <p v-if="isPending" class="px-2 py-3 text-sm text-muted-foreground">جارٍ البحث…</p>
              <p v-else-if="(results?.length ?? 0) === 0" class="px-2 py-3 text-sm text-muted-foreground">
                لا توجد نتائج مطابقة
              </p>
              <button
                v-for="(option, index) in results ?? []"
                :key="option.id"
                type="button"
                :data-active="index === activeIndex"
                :class="
                  cn(
                    'relative flex w-full cursor-default select-none items-center rounded-sm py-1 pe-2 ps-2 text-sm outline-none',
                    index === activeIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
                  )
                "
                @mouseenter="activeIndex = index"
                @click="selectOption(option)"
              >
                <span class="flex w-full flex-col gap-0.5 text-start">
                  <span
                    v-if="option.ref_no || option.type || option.party_name || optionDate(option) || option.children_count"
                    class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] leading-tight text-muted-foreground"
                  >
                    <span v-if="option.ref_no" dir="ltr" class="font-bold text-foreground">{{ option.ref_no }}</span>
                    <span
                      v-if="option.type"
                      :class="option.type === 'incoming' ? 'font-semibold text-primary' : 'font-semibold text-emerald-600 dark:text-emerald-400'"
                    >
                      {{ option.type === 'incoming' ? 'وارد' : 'صادر' }}
                    </span>
                    <span v-if="option.party_name" class="max-w-44 truncate">{{ option.party_name }}</span>
                    <span v-if="optionDate(option)">{{ formatDate(optionDate(option)) }}</span>
                    <span v-if="option.children_count">الأبناء {{ option.children_count }}</span>
                  </span>
                  <span class="break-words text-sm leading-snug">{{ option.title ?? option.name }}</span>
                </span>
              </button>
            </div>
          </div>

          <aside
            v-if="activeOption"
            class="hidden w-80 shrink-0 space-y-4 self-stretch overflow-y-auto border-s bg-muted/30 p-3 md:block"
          >
            <div class="space-y-1.5">
              <div class="flex flex-wrap items-center gap-1.5">
                <Badge
                  v-if="activeOption.type"
                  :variant="activeOption.type === 'incoming' ? 'default' : 'success'"
                  class="px-1.5 py-0 text-[11px]"
                >
                  {{ activeOption.type === 'incoming' ? 'وارد' : 'صادر' }}
                </Badge>
                <span v-if="activeOption.ref_no" dir="ltr" class="text-sm font-bold">
                  {{ activeOption.ref_no }}
                </span>
              </div>
              <p class="break-words whitespace-pre-line text-sm font-bold leading-snug">
                {{ activeOption.title ?? activeOption.name }}
              </p>
            </div>

            <div
              v-if="activeOption.ref_no || activeOption.party_ref_no || activeOption.ref_date || activeOption.party_ref_date"
              class="space-y-1.5 border-t pt-3"
            >
              <h4 class="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                <Hash class="size-3.5" />
                المراجع والتواريخ
              </h4>
              <dl class="space-y-1 text-xs">
                <div v-if="activeOption.ref_no" class="grid grid-cols-[5.5rem_1fr] gap-2">
                  <dt class="text-muted-foreground">الإشارة</dt>
                  <dd dir="ltr" class="break-words font-semibold">{{ activeOption.ref_no }}</dd>
                </div>
                <div v-if="activeOption.ref_date" class="grid grid-cols-[5.5rem_1fr] gap-2">
                  <dt class="text-muted-foreground">تاريخ الإشارة</dt>
                  <dd class="font-semibold">{{ formatDate(activeOption.ref_date) }}</dd>
                </div>
                <div v-if="activeOption.party_ref_no" class="grid grid-cols-[5.5rem_1fr] gap-2">
                  <dt class="text-muted-foreground">إشارة الجهة</dt>
                  <dd dir="ltr" class="break-words font-semibold">{{ activeOption.party_ref_no }}</dd>
                </div>
                <div v-if="activeOption.party_ref_date" class="grid grid-cols-[5.5rem_1fr] gap-2">
                  <dt class="text-muted-foreground">تاريخ إشارة الجهة</dt>
                  <dd class="font-bold text-foreground">{{ formatDate(activeOption.party_ref_date) }}</dd>
                </div>
              </dl>
            </div>

            <div
              v-if="activeOption.party_name || activeOption.project_names?.length"
              class="space-y-1.5 border-t pt-3"
            >
              <h4 class="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                <Building2 class="size-3.5" />
                الجهات والمشاريع
              </h4>
              <dl class="space-y-1.5 text-xs">
                <div v-if="activeOption.party_name" class="grid grid-cols-[5.5rem_1fr] gap-2">
                  <dt class="text-muted-foreground">{{ activeOption.type === 'incoming' ? 'من جهة' : 'إلى جهة' }}</dt>
                  <dd class="break-words font-semibold">{{ activeOption.party_name }}</dd>
                </div>
                <div v-if="activeOption.project_names?.length" class="grid grid-cols-[5.5rem_1fr] gap-2">
                  <dt class="text-muted-foreground">المشاريع</dt>
                  <dd class="flex flex-wrap gap-1">
                    <Badge
                      v-for="name in activeOption.project_names"
                      :key="name"
                      variant="outline"
                      class="px-1.5 py-0 text-[11px]"
                    >
                      {{ name }}
                    </Badge>
                  </dd>
                </div>
              </dl>
            </div>

            <div
              v-if="activeOption.created_at || activeOption.children_count || activeOption.breadcrumb"
              class="space-y-1.5 border-t pt-3"
            >
              <h4 class="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                <GitBranch class="size-3.5" />
                التسلسل والتواريخ
              </h4>
              <dl class="space-y-1 text-xs">
                <div v-if="activeOption.created_at" class="grid grid-cols-[5.5rem_1fr] gap-2">
                  <dt class="text-muted-foreground">تاريخ الإنشاء</dt>
                  <dd class="font-semibold">{{ formatDate(activeOption.created_at) }}</dd>
                </div>
                <div v-if="activeOption.children_count" class="grid grid-cols-[5.5rem_1fr] gap-2">
                  <dt class="text-muted-foreground">عدد الأبناء</dt>
                  <dd class="font-semibold">{{ activeOption.children_count }}</dd>
                </div>
                <div v-if="activeOption.breadcrumb" class="grid grid-cols-[5.5rem_1fr] gap-2">
                  <dt class="text-muted-foreground">التسلسل الأبوي</dt>
                  <dd dir="ltr" class="break-words text-end font-semibold">{{ activeOption.breadcrumb }}</dd>
                </div>
              </dl>
            </div>

            <div v-if="activeOption.content_snippet" class="space-y-1.5 border-t pt-3">
              <h4 class="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                <AlignLeft class="size-3.5" />
                المحتوى
              </h4>
              <p
                class="line-clamp-6 whitespace-pre-line break-words rounded-md border bg-background/60 p-2 text-xs leading-relaxed text-muted-foreground"
              >
                {{ activeOption.content_snippet }}
              </p>
            </div>
          </aside>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
