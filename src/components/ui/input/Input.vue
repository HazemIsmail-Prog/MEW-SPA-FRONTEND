<script setup lang="ts">
import { cn } from '@/lib/utils'

const model = defineModel<string | number>({ default: '' })

const props = withDefaults(
  defineProps<{
    type?: string
    placeholder?: string
    disabled?: boolean
    class?: string
    id?: string
  }>(),
  { type: 'text' },
)
</script>

<template>
  <input
    v-bind="$attrs"
    :id="props.id"
    v-model="model"
    :type="props.type"
    :placeholder="props.placeholder"
    :disabled="props.disabled"
    :class="
      cn(
        // `flex` breaks the native date input's internal layout (segments +
        // picker indicator), so date inputs must stay block-level.
        props.type === 'date' || props.type === 'datetime-local' ? 'block' : 'flex',
        'h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
        props.class,
      )
    "
  />
</template>
