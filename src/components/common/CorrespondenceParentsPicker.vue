<script setup lang="ts">
import CorrespondenceSearchPicker from './CorrespondenceSearchPicker.vue'
import type { Option } from '@/types/api'

withDefaults(
  defineProps<{
    excludeCorrespondenceId?: number
    excludeIds?: number[]
    placeholder?: string
    disabled?: boolean
  }>(),
  { placeholder: 'إضافة مراسلة أب…', excludeIds: () => [] },
)

const emit = defineEmits<{ add: [option: Option] }>()
</script>

<template>
  <CorrespondenceSearchPicker
    :placeholder="placeholder"
    :exclude-ids="excludeIds"
    :endpoint-params="{ exclude_correspondence_id: excludeCorrespondenceId }"
    :disabled="disabled"
    @add="emit('add', $event)"
  />
</template>
