<script setup lang="ts">
import { ArrowRight } from 'lucide-vue-next'
import { computed, nextTick, ref } from 'vue'
import PageHeader from '@/components/common/PageHeader.vue'
import Button from '@/components/ui/button/Button.vue'
import CorrespondenceThreadColumn from './CorrespondenceThreadColumn.vue'
import type { CorrespondenceItem } from '@/types/api'

const selectedPath = ref<CorrespondenceItem[]>([])
// Furthest column the user has moved to; the back button decreases it one
// column at a time so the user can walk back through every column.
const activeDepth = ref(0)

const columnDepths = computed(() => Array.from({ length: selectedPath.value.length + 1 }, (_, index) => index))

function parentIdForDepth(depth: number): number | null {
  return depth === 0 ? null : (selectedPath.value[depth - 1]?.id ?? null)
}

function selectedIdForDepth(depth: number): number | null {
  return selectedPath.value[depth]?.id ?? null
}

function scrollToDepth(depth: number, inline: ScrollLogicalPosition): void {
  document.querySelector(`[data-thread-depth="${depth}"]`)?.scrollIntoView({
    behavior: 'smooth',
    inline,
    block: 'nearest',
  })
}

function onSelect(selectedCorrespondence: CorrespondenceItem, depth: number): void {
  selectedPath.value = [...selectedPath.value.slice(0, depth), selectedCorrespondence]
  activeDepth.value = depth + 1

  void nextTick(() => {
    scrollToDepth(depth + 1, 'end')
  })
}

function goToPreviousColumn(): void {
  if (activeDepth.value === 0) return
  activeDepth.value -= 1
  scrollToDepth(activeDepth.value, 'nearest')
}
</script>

<template>
  <div class="flex flex-col gap-4" style="height: calc(100dvh - 112px)">
    <PageHeader
      title="سلسلة المراسلات"
      description="اختر مراسلةً جذريةً من العمود الأيمن، ثم تابع مراسلاته الأبناء في الأعمدة التالية حتى آخر مراسلة في السلسلة"
    >
      <template #actions>
        <Button
          v-if="activeDepth > 0"
          variant="outline"
          size="sm"
          class="lg:hidden"
          aria-label="العودة إلى العمود السابق"
          @click="goToPreviousColumn"
        >
          <ArrowRight class="size-4" />
          العمود السابق
        </Button>
      </template>
    </PageHeader>

    <div class="flex min-h-0 flex-1 gap-3 overflow-x-auto overflow-y-hidden pb-3">
      <div
        v-for="depth in columnDepths"
        :key="`${depth}-${parentIdForDepth(depth)}`"
        :data-thread-depth="depth"
        class="flex min-h-0 w-[85vw] max-w-sm shrink-0 flex-col overflow-hidden rounded-xl border bg-card shadow-sm lg:w-[calc((100%_-_2.25rem)/4)] lg:max-w-none"
      >
        <CorrespondenceThreadColumn
          :parent-id="parentIdForDepth(depth)"
          :depth="depth"
          :selected-id="selectedIdForDepth(depth)"
          @select="onSelect($event, depth)"
        />
      </div>
    </div>
  </div>
</template>
