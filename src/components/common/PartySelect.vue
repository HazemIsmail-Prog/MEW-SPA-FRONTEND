<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { Check, ChevronDown, Search, X } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { api } from '@/lib/api'
import { cn, debounce } from '@/lib/utils'
import type { Option, Single } from '@/types/api'

const model = defineModel<string | undefined>({ default: undefined })

const props = withDefaults(
  defineProps<{
    placeholder?: string
    selectedLabel?: string
    disabled?: boolean
    id?: string
    excludeId?: number
  }>(),
  { placeholder: 'اختر…' },
)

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
  queryKey: computed(() => ['parties-search', debouncedQuery.value]),
  queryFn: async () => {
    const { data } = await api.get<Single<Option[]>>('/api/v1/options/parties', {
      params: { search: debouncedQuery.value.trim() || undefined },
    })
    return data.data
  },
  enabled: open,
})

// Hide the excluded party (e.g. the current user's own) unless it is
// the currently selected value.
const results = computed(() =>
  (rawResults.value ?? []).filter(
    (option) => option.id !== props.excludeId || String(option.id) === model.value,
  ),
)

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
  model.value = String(option.id)
  open.value = false
}

function clearValue(event: Event): void {
  event.stopPropagation()
  event.preventDefault()
  model.value = undefined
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
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <button
        :id="props.id"
        type="button"
        :disabled="props.disabled"
        class="flex min-h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span class="min-w-0 break-words" :class="!props.selectedLabel && 'text-muted-foreground'">
          {{ props.selectedLabel ?? props.placeholder }}
        </span>
        <span class="flex shrink-0 items-center gap-1">
          <X
            v-if="model !== undefined"
            class="size-4 opacity-60 hover:opacity-100"
            @click="clearValue"
          />
          <ChevronDown class="size-4 opacity-50" />
        </span>
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        align="start"
        :side-offset="4"
        class="z-[60] w-[var(--reka-popover-trigger-width)] min-w-56 rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
      >
        <div class="relative mb-1">
          <Search class="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            ref="searchInputRef"
            v-model="query"
            type="text"
            placeholder="بحث باسم الجهة…"
            class="flex h-9 w-full rounded-md border border-input bg-background py-1 pe-3 ps-9 text-start text-sm shadow-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            @keydown="onSearchKeydown"
          />
        </div>

        <div ref="listRef" class="max-h-64 overflow-y-auto">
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
                'relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pe-8 ps-2 text-sm outline-none',
                index === activeIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
                String(option.id) === model && 'font-semibold',
              )
            "
            @mouseenter="activeIndex = index"
            @click="selectOption(option)"
          >
            <span class="min-w-0 break-words">{{ option.name }}</span>
            <span v-if="String(option.id) === model" class="absolute end-2 flex size-3.5 items-center justify-center">
              <Check class="size-4" />
            </span>
          </button>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
