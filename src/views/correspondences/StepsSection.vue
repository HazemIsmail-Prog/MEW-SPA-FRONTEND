<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ArrowDown, ArrowUp, CalendarDays, GripVertical, Loader2, Pencil, Plus, Trash2 } from 'lucide-vue-next'
import { ref } from 'vue'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import FieldError from '@/components/common/FieldError.vue'
import Button from '@/components/ui/button/Button.vue'
import Input from '@/components/ui/input/Input.vue'
import Textarea from '@/components/ui/textarea/Textarea.vue'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { cn, formatDate, kuwaitTodayKey } from '@/lib/utils'
import type { Single, StepItem } from '@/types/api'

const props = withDefaults(defineProps<{
  correspondenceId: number
  canManage: boolean
  compact?: boolean
}>(), { compact: false })

const queryClient = useQueryClient()

const { data: steps, isPending } = useQuery({
  queryKey: ['correspondence-steps', props.correspondenceId],
  queryFn: async () => {
    const { data } = await api.get<{ data: StepItem[] }>(`/api/v1/correspondences/${props.correspondenceId}/steps`)
    return data.data
  },
  // Never reuse cached steps: every panel open fetches the current version.
  staleTime: 0,
  gcTime: 0,
})

function invalidate(): void {
  void queryClient.invalidateQueries({ queryKey: ['correspondence-steps', props.correspondenceId] })
  void queryClient.invalidateQueries({ queryKey: ['correspondences'] })
  void queryClient.invalidateQueries({ queryKey: ['correspondence', props.correspondenceId] })
}

const newAction = ref('')
const newDate = ref('')
const addErrors = ref<Record<string, string[]>>({})
const addMutation = useMutation({
  mutationFn: async () => {
    const { data } = await api.post<Single<StepItem>>(`/api/v1/correspondences/${props.correspondenceId}/steps`, {
      action: newAction.value,
      date: newDate.value || null,
    })
    return data.data
  },
  onSuccess: () => {
    newAction.value = ''
    newDate.value = ''
    addErrors.value = {}
    invalidate()
  },
  onError: (error) => {
    addErrors.value = fieldErrors(error)
    if (Object.keys(addErrors.value).length === 0) toast.error(errorMessage(error))
  },
})

const toggleMutation = useMutation({
  mutationFn: async (step: StepItem) => {
    await api.put(`/api/v1/correspondences/${props.correspondenceId}/steps/${step.id}/toggle-completed`, {
      is_completed: !step.is_completed,
    })
  },
  onSuccess: invalidate,
  onError: (error) => toast.error(errorMessage(error)),
})

const editingId = ref<number | null>(null)
const editingText = ref('')
const editingDate = ref('')
const editErrors = ref<Record<string, string[]>>({})
const updateMutation = useMutation({
  mutationFn: async (step: StepItem) => {
    await api.put(`/api/v1/correspondences/${props.correspondenceId}/steps/${step.id}`, {
      action: editingText.value,
      date: editingDate.value || null,
    })
  },
  onSuccess: () => {
    editingId.value = null
    editErrors.value = {}
    invalidate()
  },
  onError: (error) => {
    editErrors.value = fieldErrors(error)
    if (Object.keys(editErrors.value).length === 0) toast.error(errorMessage(error))
  },
})

const deleting = ref<StepItem | null>(null)

const deleteMutation = useMutation({
  mutationFn: async (step: StepItem) => {
    await api.delete(`/api/v1/correspondences/${props.correspondenceId}/steps/${step.id}`)
  },
  onSuccess: () => {
    deleting.value = null
    invalidate()
  },
  onError: (error) => toast.error(errorMessage(error)),
})

const reorderMutation = useMutation({
  mutationFn: async ({ step, newPosition }: { step: StepItem; newPosition: number }) => {
    await api.post(`/api/v1/correspondences/${props.correspondenceId}/steps/reorder`, {
      id: step.id,
      newPosition,
    })
  },
  onSuccess: invalidate,
  onError: (error) => toast.error(errorMessage(error)),
})

function moveStep(step: StepItem, direction: -1 | 1): void {
  const list = steps.value ?? []
  const index = list.findIndex((s) => s.id === step.id)
  const target = index + direction
  if (index < 0 || target < 0 || target >= list.length) return
  reorderMutation.mutate({ step, newPosition: target })
}

const draggedId = ref<number | null>(null)
const dragHandleId = ref<number | null>(null)
const dragOverId = ref<number | null>(null)

function onDrop(target: StepItem): void {
  if (draggedId.value === null) return
  const list = steps.value ?? []
  const dragged = list.find((s) => s.id === draggedId.value)
  const targetIndex = list.findIndex((s) => s.id === target.id)
  draggedId.value = null
  dragOverId.value = null
  if (dragged && targetIndex >= 0) {
    reorderMutation.mutate({ step: dragged, newPosition: targetIndex })
  }
}
</script>

<template>
  <section class="@container space-y-3" :class="compact && 'text-sm'">
    <h3 class="font-semibold">إجراءات المتابعة</h3>

    <div v-if="isPending" class="flex items-center justify-center gap-2 py-6 text-muted-foreground" role="status" aria-label="جارٍ تحميل الإجراءات">
      <Loader2 class="size-5 animate-spin" />
      <span class="text-sm">جارٍ التحميل…</span>
    </div>

    <p v-else-if="(steps?.length ?? 0) === 0" class="rounded-md border border-dashed py-6 text-center text-sm text-muted-foreground">
      لا توجد إجراءات بعد
    </p>

    <ol v-else class="space-y-2">
      <li
        v-for="(step, index) in steps"
        :key="step.id"
        :draggable="canManage && dragHandleId === step.id"
        :class="
          cn(
            'flex flex-wrap items-start gap-x-2 gap-y-1 rounded-lg border bg-card px-3 py-2.5',
            dragOverId === step.id && 'border-primary ring-1 ring-primary',
          )
        "
        @dragstart="draggedId = step.id"
        @dragend="draggedId = null; dragHandleId = null; dragOverId = null"
        @dragover.prevent="dragOverId = step.id"
        @dragleave="dragOverId = null"
        @drop.prevent="onDrop(step)"
      >
        <GripVertical
          v-if="canManage"
          class="mt-1 hidden size-4 shrink-0 cursor-grab text-muted-foreground @lg:block"
          @pointerdown="dragHandleId = step.id"
          @pointerup="dragHandleId = null"
        />
        <template v-if="editingId === step.id">
          <div class="flex min-w-0 flex-1 flex-col gap-2">
            <Textarea v-model="editingText" :class="compact ? 'max-h-32 overflow-y-auto' : ''" />
            <div class="flex flex-wrap items-center gap-2">
              <Input v-model="editingDate" type="date" class="w-40 @md:w-44" aria-label="تاريخ الإجراء" />
              <Button type="button" variant="outline" size="sm" @click="editingDate = kuwaitTodayKey()">
                <CalendarDays class="size-4" />
                اليوم
              </Button>
              <span class="flex-1" />
              <Button size="sm" :disabled="updateMutation.isPending.value" @click="updateMutation.mutate(step)">حفظ</Button>
              <Button size="sm" variant="outline" @click="editingId = null">إلغاء</Button>
            </div>
            <FieldError :message="editErrors.action?.[0] ?? editErrors.date?.[0]" />
          </div>
        </template>

        <template v-else>
          <div class="flex w-full min-w-0 items-start gap-2 pb-1 @md:w-auto @md:flex-1 @md:pb-0">
            <input
              type="checkbox"
              class="mt-1 size-4 shrink-0 accent-primary"
              :class="canManage && 'cursor-pointer'"
              :checked="step.is_completed"
              :disabled="!canManage || toggleMutation.isPending.value"
              :aria-label="step.is_completed ? 'إلغاء تحديد الإجراء كمكتمل' : 'تحديد الإجراء كمكتمل'"
              @change="toggleMutation.mutate(step)"
            />
            <span class="min-w-0 flex-1">
              <span
                class="whitespace-pre-line break-words select-text"
                :class="!step.is_completed && 'text-destructive'"
              >
                {{ step.action }}
              </span>
              <span v-if="step.date" class="mt-0.5 block text-muted-foreground" :class="compact ? 'text-[11px]' : 'text-xs'">
                {{ formatDate(step.date) }}
              </span>
            </span>
          </div>

          <div v-if="canManage" class="flex w-full shrink-0 items-center justify-end gap-0.5 @md:w-auto">
            <Button variant="ghost" size="icon" class="size-8 @md:size-9" aria-label="نقل للأعلى" :disabled="index === 0" @click="moveStep(step, -1)">
              <ArrowUp class="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              class="size-8 @md:size-9"
              aria-label="نقل للأسفل"
              :disabled="index === (steps?.length ?? 0) - 1"
              @click="moveStep(step, 1)"
            >
              <ArrowDown class="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              class="size-8 @md:size-9"
              aria-label="تعديل الإجراء"
              @click="editingId = step.id; editingText = step.action; editingDate = step.date ?? ''; editErrors = {}"
            >
              <Pencil class="size-4" />
            </Button>
            <Button variant="ghost" size="icon" class="size-8 @md:size-9" aria-label="حذف الإجراء" @click="deleting = step">
              <Trash2 class="size-4 text-destructive" />
            </Button>
          </div>
        </template>
      </li>
    </ol>

    <form v-if="canManage && !isPending" class="space-y-2" @submit.prevent="addMutation.mutate()">
      <Textarea
        v-model="newAction"
        :class="compact ? 'max-h-32 overflow-y-auto' : ''"
        placeholder="أضف إجراء متابعة جديد…"
      />
      <div class="flex flex-wrap items-center gap-2">
        <Input v-model="newDate" type="date" class="w-40 @md:w-44" aria-label="تاريخ الإجراء (اختياري)" />
        <Button type="button" variant="outline" size="sm" @click="newDate = kuwaitTodayKey()">
          <CalendarDays class="size-4" />
          اليوم
        </Button>
        <span class="text-xs text-muted-foreground">التاريخ اختياري</span>
        <span class="flex-1" />
        <Button type="submit" :disabled="!newAction.trim() || addMutation.isPending.value">
          <Plus class="size-4" />
          إضافة
        </Button>
      </div>
      <FieldError :message="addErrors.action?.[0] ?? addErrors.date?.[0]" />
    </form>

    <ConfirmDialog
      :open="deleting !== null"
      title="حذف الإجراء"
      :message="`سيتم حذف الإجراء «${deleting?.action ?? ''}» نهائياً. هل أنت متأكد؟`"
      confirm-label="حذف"
      destructive
      :loading="deleteMutation.isPending.value"
      @update:open="(value) => { if (!value) deleting = null }"
      @confirm="deleting && deleteMutation.mutate(deleting)"
    />
  </section>
</template>
