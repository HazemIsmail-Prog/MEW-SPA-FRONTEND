<script setup lang="ts">
import { X } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { cn } from '@/lib/utils'

const open = defineModel<boolean>('open', { default: false })

const props = defineProps<{
  title?: string
  description?: string
  contentClass?: string
}>()

/**
 * The snippet picker (double-Shift) is portaled outside the dialog content.
 * Treat interactions with it as inside the dialog so clicking/keyboard-focus
 * in the picker does not dismiss the dialog underneath.
 */
function handleOutsideInteraction(event: CustomEvent): void {
  const target = (event.detail as { originalEvent?: Event } | undefined)?.originalEvent
    ?.target as HTMLElement | null | undefined
  if (target?.closest?.('[data-snippet-picker]')) {
    event.preventDefault()
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/60" />
      <DialogContent
        @pointer-down-outside="handleOutsideInteraction"
        @focus-outside="handleOutsideInteraction"
        @interact-outside="handleOutsideInteraction"
        :class="
          cn(
            'fixed left-1/2 top-1/2 z-50 grid max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-lg border bg-background p-4 shadow-lg sm:p-6',
            props.contentClass,
          )
        "
      >
        <div v-if="title || description || $slots.header" class="flex flex-col gap-1.5">
          <slot name="header">
            <DialogTitle v-if="title" class="pe-6 text-lg font-semibold leading-snug tracking-tight break-words">
              {{ title }}
            </DialogTitle>
            <DialogDescription v-if="description" class="text-sm text-muted-foreground">
              {{ description }}
            </DialogDescription>
          </slot>
        </div>
        <slot />
        <div v-if="$slots.footer">
          <slot name="footer" />
        </div>
        <DialogClose
          class="absolute end-3 top-3 rounded-sm opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring sm:end-4 sm:top-4"
          aria-label="إغلاق"
        >
          <X class="size-4" />
        </DialogClose>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
