<script setup lang="ts">
import { watch } from 'vue'

const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(
  defineProps<{
    title?: string
    message?: string
    confirmLabel?: string
    cancelLabel?: string
    destructive?: boolean
    loading?: boolean
  }>(),
  {
    title: 'تأكيد الإجراء',
    message: 'هل أنت متأكد؟ لا يمكن التراجع عن هذا الإجراء.',
    confirmLabel: 'تأكيد',
    cancelLabel: 'إلغاء',
    destructive: false,
    loading: false,
  },
)

const emit = defineEmits<{ confirm: [] }>()

// Use the browser confirmation box instead of an in-app dialog.
watch(open, (isOpen) => {
  if (!isOpen) return
  const text = props.title ? `${props.title}\n\n${props.message}` : props.message
  if (window.confirm(text)) {
    emit('confirm')
  }
  open.value = false
})
</script>

<template>
  <span class="hidden" aria-hidden="true" />
</template>
