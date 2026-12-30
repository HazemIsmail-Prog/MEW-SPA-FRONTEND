<script setup lang="ts">
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { AlertTriangle, Loader2, Play } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import Button from '@/components/ui/button/Button.vue'
import { api, errorMessage } from '@/lib/api'

defineProps<{
  show: boolean
}>()

const queryClient = useQueryClient()

const startMutation = useMutation({
  mutationFn: async () => {
    await api.post('/api/v1/queue/start')
  },
  onSuccess: () => {
    toast.success('تم تشغيل عامل الطابور')
  },
  onError: (error) => toast.error(errorMessage(error)),
  onSettled: () => {
    void queryClient.invalidateQueries({ queryKey: ['queue', 'status'] })
    void queryClient.invalidateQueries({ queryKey: ['queue', 'workers'] })
  },
})
</script>

<template>
  <div
    v-if="show"
    role="alert"
    class="mt-2.5 flex flex-wrap items-center gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-2 py-1.5"
  >
    <AlertTriangle class="size-4 shrink-0 text-destructive" />
    <p class="min-w-0 flex-1 text-[11px]">
      عامل الطابور متوقف — لن يكتمل التحقق حتى يتم تشغيله.
    </p>
    <Button
      variant="outline"
      size="sm"
      class="min-h-9 shrink-0 text-destructive hover:text-destructive"
      :disabled="startMutation.isPending.value"
      @click="startMutation.mutate()"
    >
      <Loader2 v-if="startMutation.isPending.value" class="size-4 animate-spin" />
      <Play v-else class="size-4" />
      تشغيل العامل
    </Button>
  </div>
</template>
