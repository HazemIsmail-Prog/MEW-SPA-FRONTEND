<script setup lang="ts">
import Dialog from '@/components/ui/dialog/Dialog.vue'
import StepsSection from './StepsSection.vue'
import type { CorrespondenceItem } from '@/types/api'

const open = defineModel<boolean>('open', { default: false })

defineProps<{
  correspondence: CorrespondenceItem | null
}>()
</script>

<template>
  <Dialog
    v-model:open="open"
    :title="correspondence ? `إجراءات المتابعة — ${correspondence.title}` : 'إجراءات المتابعة'"
    content-class="max-w-2xl"
  >
    <StepsSection
      v-if="correspondence"
      :key="correspondence.id"
      :correspondence-id="correspondence.id"
      :can-manage="correspondence.can_update"
    />
  </Dialog>
</template>
