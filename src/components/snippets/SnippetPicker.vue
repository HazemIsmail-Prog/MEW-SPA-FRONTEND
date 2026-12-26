<script setup lang="ts">
import { CornerDownLeft, Search } from 'lucide-vue-next'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import Badge from '@/components/ui/badge/Badge.vue'
import Input from '@/components/ui/input/Input.vue'
import { appendTextToElement, createDoubleShiftDetector, filterSnippets, isEditableElement } from '@/lib/snippetTrigger'
import { cn } from '@/lib/utils'
import { useAllSnippets } from '@/queries/snippets'
import { useAuthStore } from '@/stores/auth'
import type { Snippet } from '@/types/api'

const auth = useAuthStore()
const snippetsQuery = useAllSnippets()

const open = ref(false)
const query = ref('')
const activeIndex = ref(0)
const targetElement = ref<HTMLElement | null>(null)
const anchorRect = ref({ left: 0, top: 0, width: 0, height: 0 })
const side = ref<'bottom' | 'top'>('bottom')
const searchInputRef = ref<HTMLInputElement | null>(null)
const listRef = ref<HTMLElement | null>(null)

const filtered = computed(() => filterSnippets(snippetsQuery.data.value ?? [], query.value))

watch(query, () => {
  activeIndex.value = 0
})

watch(filtered, (list) => {
  if (activeIndex.value > list.length - 1) activeIndex.value = Math.max(list.length - 1, 0)
})

function openPicker(element: HTMLElement): void {
  targetElement.value = element
  const rect = element.getBoundingClientRect()
  anchorRect.value = { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
  side.value = rect.bottom + 380 > window.innerHeight ? 'top' : 'bottom'
  query.value = ''
  activeIndex.value = 0
  open.value = true
  void nextTick(() => searchInputRef.value?.focus())
}

function closePicker(): void {
  open.value = false
}

function insertSnippet(snippet: Snippet): void {
  const element = targetElement.value
  closePicker()
  if (!element) return
  if (appendTextToElement(element, snippet.content)) {
    void nextTick(() => element.focus())
  }
}

function scrollActiveIntoView(): void {
  void nextTick(() => {
    listRef.value?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  })
}

function onSearchKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const list = filtered.value
    if (list.length === 0) return
    const delta = event.key === 'ArrowDown' ? 1 : -1
    activeIndex.value = (activeIndex.value + delta + list.length) % list.length
    scrollActiveIntoView()
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const snippet = filtered.value[activeIndex.value]
    if (snippet) insertSnippet(snippet)
  }
}

const detector = createDoubleShiftDetector((target) => {
  if (target instanceof HTMLElement) openPicker(target)
})

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!auth.isAuthenticated || open.value) return
  if (!isEditableElement(event.target)) return
  detector({
    key: event.key,
    repeat: event.repeat,
    ctrlKey: event.ctrlKey,
    altKey: event.altKey,
    metaKey: event.metaKey,
    target: event.target,
  })
}

function onViewportChange(event: Event): void {
  if (!open.value) return
  const target = event.target as HTMLElement | null
  if (target?.closest?.('[data-snippet-picker]')) return
  closePicker()
}

onMounted(() => {
  document.addEventListener('keydown', onDocumentKeydown, true)
  window.addEventListener('resize', onViewportChange)
  window.addEventListener('scroll', onViewportChange, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDocumentKeydown, true)
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('scroll', onViewportChange, true)
})
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverAnchor as-child>
      <div
        aria-hidden="true"
        class="pointer-events-none fixed z-0"
        :style="{
          left: `${anchorRect.left}px`,
          top: `${anchorRect.top}px`,
          width: `${Math.max(anchorRect.width, 1)}px`,
          height: `${Math.max(anchorRect.height, 1)}px`,
        }"
      />
    </PopoverAnchor>
    <PopoverPortal>
      <PopoverContent
        data-snippet-picker
        :side="side"
        align="start"
        :side-offset="6"
        class="z-[100] w-[min(22rem,calc(100vw-2rem))] rounded-lg border bg-popover p-2 text-popover-foreground shadow-lg"
      >
        <div class="relative mb-2">
          <Search class="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref="searchInputRef"
            v-model="query"
            placeholder="بحث في النصوص الجاهزة…"
            class="ps-8 pe-3 text-start"
            @keydown="onSearchKeydown"
          />
        </div>

        <div v-if="snippetsQuery.isPending.value" class="px-2 py-4 text-sm text-muted-foreground">
          جارٍ التحميل…
        </div>

        <div v-else-if="filtered.length === 0" class="space-y-2 px-2 py-3 text-center">
          <p class="text-sm text-muted-foreground">لا توجد نصوص مطابقة</p>
          <RouterLink
            :to="{ name: 'snippets' }"
            class="text-sm font-medium text-primary hover:underline"
            @click="closePicker"
          >
            إدارة النصوص الجاهزة
          </RouterLink>
        </div>

        <div v-else ref="listRef" class="max-h-64 space-y-0.5 overflow-y-auto">
          <button
            v-for="(snippet, index) in filtered"
            :key="snippet.id"
            type="button"
            :data-active="index === activeIndex"
            :class="
              cn(
                'flex w-full items-start gap-2 rounded-md px-2 py-2 text-start transition-colors',
                index === activeIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
              )
            "
            @mouseenter="activeIndex = index"
            @click="insertSnippet(snippet)"
          >
            <CornerDownLeft v-if="index === activeIndex" class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span class="line-clamp-2 min-w-0 flex-1 whitespace-pre-line text-sm font-medium">{{ snippet.content }}</span>
            <Badge
              v-if="snippet.is_global && snippet.user_id !== auth.user?.id"
              variant="secondary"
              class="shrink-0 text-[10px]"
            >
              عام
            </Badge>
          </button>
        </div>

        <p class="mt-2 border-t pt-2 text-[11px] text-muted-foreground">
          Enter للإدراج في نهاية الحقل · Esc للإغلاق
        </p>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
