<script setup lang="ts">
import Dialog from '@/components/ui/dialog/Dialog.vue'
import AttachmentsSection from './AttachmentsSection.vue'
import type { CorrespondenceItem } from '@/types/api'

const open = defineModel<boolean>('open', { default: false })

defineProps<{
  correspondence: CorrespondenceItem | null
}>()
</script>

<template>
  <Dialog
    v-model:open="open"
    :title="correspondence ? `مرفقات المراسلة — ${correspondence.title}` : 'مرفقات المراسلة'"
    content-class="max-w-2xl"
  >
    <AttachmentsSection
      v-if="correspondence"
      :key="correspondence.id"
      :correspondence-id="correspondence.id"
      :can-manage="correspondence.can_update"
    />
  </Dialog>
</template>
