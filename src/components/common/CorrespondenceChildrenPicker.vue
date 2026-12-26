<script setup lang="ts">
import CorrespondenceSearchPicker from './CorrespondenceSearchPicker.vue'
import type { Option } from '@/types/api'

withDefaults(
  defineProps<{
    assignableTo: number
    excludeIds?: number[]
    placeholder?: string
    disabled?: boolean
  }>(),
  { placeholder: 'إضافة مراسلة ابنة موجودة…', excludeIds: () => [] },
)

const emit = defineEmits<{ add: [option: Option] }>()
</script>

<template>
  <CorrespondenceSearchPicker
    :placeholder="placeholder"
    :exclude-ids="excludeIds"
    :endpoint-params="{ assignable_to: assignableTo }"
    :disabled="disabled"
    @add="emit('add', $event)"
  />
</template>
