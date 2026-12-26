<script setup lang="ts">
import { Inbox } from 'lucide-vue-next'
import Button from '@/components/ui/button/Button.vue'

const props = withDefaults(
  defineProps<{
    title?: string
    message?: string
    retry?: () => void
    retryLabel?: string
  }>(),
  {
    title: 'لا توجد نتائج',
    message: 'جرّب تعديل البحث أو عوامل التصفية.',
    retryLabel: 'إعادة المحاولة',
  },
)

function handleRetry(): void {
  props.retry?.()
}
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-12 text-center">
    <Inbox class="size-10 text-muted-foreground" />
    <p class="font-semibold">{{ title }}</p>
    <p class="text-sm text-muted-foreground">{{ message }}</p>
    <Button v-if="retry" variant="outline" size="sm" @click="handleRetry">
      {{ retryLabel }}
    </Button>
    <slot />
  </div>
</template>
