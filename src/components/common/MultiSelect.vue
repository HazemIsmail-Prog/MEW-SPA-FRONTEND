<script setup lang="ts">
import { Check, ChevronDown, Search, X } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { cn } from '@/lib/utils'

export interface MultiSelectOption {
  id: string | number
  label: string
}

const model = defineModel<(string | number)[]>({ default: () => [] })

const props = withDefaults(
  defineProps<{
    options: MultiSelectOption[]
    placeholder?: string
    disabled?: boolean
    class?: string
  }>(),
  { placeholder: 'اختر…' },
)

const open = ref(false)
const query = ref('')
const activeIndex = ref(0)
const searchInputRef = ref<HTMLInputElement | null>(null)
const listRef = ref<HTMLElement | null>(null)

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return props.options
  return props.options.filter((option) => option.label.toLowerCase().includes(q))
})

watch(query, () => {
  activeIndex.value = 0
})

watch(filtered, (list) => {
  if (activeIndex.value > list.length - 1) {
    activeIndex.value = Math.max(list.length - 1, 0)
  }
})

watch(open, (isOpen) => {
  if (isOpen) {
    activeIndex.value = 0
    void nextTick(() => searchInputRef.value?.focus())
  }
})

function scrollActiveIntoView(): void {
  void nextTick(() => {
    listRef.value?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  })
}

function onSearchKeydown(event: KeyboardEvent): void {
  const list = filtered.value
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (list.length === 0) return
    const delta = event.key === 'ArrowDown' ? 1 : -1
    activeIndex.value = (activeIndex.value + delta + list.length) % list.length
    scrollActiveIntoView()
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const option = list[activeIndex.value]
    if (option) toggle(option.id)
  }
}

const selectedOptions = computed(() =>
  props.options.filter((option) => model.value.includes(option.id)),
)

function toggle(id: string | number): void {
  if (model.value.includes(id)) {
    model.value = model.value.filter((value) => value !== id)
  } else {
    model.value = [...model.value, id]
  }
  query.value = ''
}

function removeChip(id: string | number): void {
  model.value = model.value.filter((value) => value !== id)
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        :disabled="props.disabled"
        :class="
          cn(
            'flex min-h-9 w-full flex-wrap items-center gap-1 rounded-md border border-input bg-background px-2 py-1.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
            props.class,
          )
        "
      >
        <template v-if="selectedOptions.length > 0">
          <span
            v-for="opt in selectedOptions"
            :key="opt.id"
            class="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground"
          >
            {{ opt.label }}
            <X
              class="size-3 shrink-0 cursor-pointer"
              @click.stop.prevent="removeChip(opt.id)"
            />
          </span>
        </template>
        <span v-else class="min-w-0 break-words text-muted-foreground">{{ props.placeholder }}</span>
        <ChevronDown class="ms-auto size-4 shrink-0 opacity-50" />
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        align="start"
        :side-offset="4"
        class="z-50 w-[var(--reka-popover-trigger-width)] min-w-52 rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
      >
        <div class="relative mb-1">
          <Search class="pointer-events-none absolute start-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            ref="searchInputRef"
            v-model="query"
            type="text"
            placeholder="بحث…"
            class="flex h-9 w-full rounded-md border border-input bg-background py-1 pe-3 ps-8 text-start text-sm shadow-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            @keydown="onSearchKeydown"
          />
        </div>
        <div ref="listRef" class="max-h-56 overflow-y-auto">
          <button
            v-for="(option, index) in filtered"
            :key="option.id"
            type="button"
            :data-active="index === activeIndex"
            :class="
              cn(
                'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-start text-sm hover:bg-accent',
                index === activeIndex && 'bg-accent text-accent-foreground',
              )
            "
            @mouseenter="activeIndex = index"
            @click="toggle(option.id)"
          >
            <span
              :class="
                cn(
                  'flex size-4 shrink-0 items-center justify-center rounded-sm border',
                  model.includes(option.id) ? 'bg-primary text-primary-foreground' : 'opacity-40',
                )
              "
            >
              <Check v-if="model.includes(option.id)" class="size-3" />
            </span>
            <span class="min-w-0 break-words">{{ option.label }}</span>
          </button>
          <p v-if="filtered.length === 0" class="px-2 py-3 text-sm text-muted-foreground">لا توجد نتائج</p>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
