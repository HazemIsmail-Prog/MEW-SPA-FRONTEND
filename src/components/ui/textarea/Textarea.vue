<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { cn } from '@/lib/utils'

const model = defineModel<string>({ default: '' })

const props = withDefaults(
  defineProps<{
    placeholder?: string
    disabled?: boolean
    rows?: number | string
    class?: string
    id?: string
  }>(),
  { rows: 1 },
)

const textareaEl = ref<HTMLTextAreaElement | null>(null)
let widthObserver: ResizeObserver | null = null
let lastWidth = 0

function resize(): void {
  const el = textareaEl.value
  if (!el || el.clientWidth === 0) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

onMounted(() => {
  resize()
  window.addEventListener('resize', resize)
  const el = textareaEl.value
  if (el) {
    lastWidth = el.clientWidth
    // A narrow or animating container wraps the text into more lines and
    // inflates scrollHeight, so recalculate when the width changes.
    widthObserver = new ResizeObserver(() => {
      const width = el.clientWidth
      if (width === lastWidth) return
      lastWidth = width
      resize()
    })
    widthObserver.observe(el)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
  widthObserver?.disconnect()
})

watch(model, () => {
  void nextTick(resize)
})
</script>

<template>
  <textarea
    ref="textareaEl"
    v-bind="$attrs"
    :id="props.id"
    v-model="model"
    :placeholder="props.placeholder"
    :disabled="props.disabled"
    :rows="props.rows"
    :class="
      cn(
        'flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
        props.class,
      )
    "
    @input="resize"
  />
</template>
