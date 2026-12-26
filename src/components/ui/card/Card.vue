<script setup lang="ts">
import { cn } from '@/lib/utils'

const props = defineProps<{ class?: string }>()
</script>

<template>
  <div :class="cn('rounded-xl border bg-card text-card-foreground shadow-sm', props.class)">
    <div v-if="$slots.header" class="flex flex-col space-y-1.5 p-4 pb-3 sm:p-6 sm:pb-3">
      <slot name="header" />
    </div>
    <div class="p-4 pt-3 first:pt-4 sm:p-6 sm:pt-3 sm:first:pt-6">
      <slot />
    </div>
    <div v-if="$slots.footer" class="flex items-center p-4 pt-0 sm:p-6 sm:pt-0">
      <slot name="footer" />
    </div>
  </div>
</template>
