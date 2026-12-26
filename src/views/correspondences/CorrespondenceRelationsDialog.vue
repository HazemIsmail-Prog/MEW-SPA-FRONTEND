<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { X } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import CorrespondenceChildrenPicker from '@/components/common/CorrespondenceChildrenPicker.vue'
import CorrespondenceParentsPicker from '@/components/common/CorrespondenceParentsPicker.vue'
import FieldError from '@/components/common/FieldError.vue'
import Button from '@/components/ui/button/Button.vue'
import Dialog from '@/components/ui/dialog/Dialog.vue'
import Label from '@/components/ui/label/Label.vue'
import Skeleton from '@/components/ui/skeleton/Skeleton.vue'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import type { CorrespondenceChildRef, CorrespondenceItem, Option, Single } from '@/types/api'

interface SelectedCorrespondence {
  id: number
  name: string
}

const open = defineModel<boolean>('open', { default: false })

const props = defineProps<{
  correspondenceId?: number | null
}>()

const queryClient = useQueryClient()

const query = useQuery({
  queryKey: computed(() => ['correspondence-relations', props.correspondenceId]),
  queryFn: async () => {
    const { data } = await api.get<Single<CorrespondenceItem>>(`/api/v1/correspondences/${props.correspondenceId}`)
    return data.data
  },
  enabled: computed(() => open.value && props.correspondenceId != null),
})

const errors = ref<Record<string, string[]>>({})
const draftParents = ref<SelectedCorrespondence[]>([])
const sourceChildren = ref<CorrespondenceChildRef[]>([])
const pendingChildAdds = ref<Option[]>([])
const detachedChildIds = ref<number[]>([])
const initializedFor = ref<number | null>(null)

const currentChildren = computed(() =>
  sourceChildren.value.filter((child) => !detachedChildIds.value.includes(child.id)),
)

function summaryLabel(item: { title: string; ref_no: string | null }): string {
  return item.ref_no ? `${item.title} (${item.ref_no})` : item.title
}

function initializeDrafts(correspondence: CorrespondenceItem): void {
  errors.value = {}
  draftParents.value = correspondence.parents?.length
    ? correspondence.parents.map((parent) => ({ id: parent.id, name: summaryLabel(parent) }))
    : (correspondence.parent_ids ?? []).map((id) => ({ id, name: `#${id}` }))
  sourceChildren.value = correspondence.children ?? []
  pendingChildAdds.value = []
  detachedChildIds.value = []
}

watch(
  () => props.correspondenceId,
  () => {
    initializedFor.value = null
  },
)

function initializeIfNeeded(): void {
  const correspondence = query.data.value
  if (open.value && correspondence && initializedFor.value !== correspondence.id) {
    initializeDrafts(correspondence)
    initializedFor.value = correspondence.id
  }
}

watch(
  () => query.data.value,
  () => initializeIfNeeded(),
)

// Closing discards the draft: reopening the same correspondence must rebuild
// it from the fetched data instead of keeping cancelled edits.
watch(open, (isOpen) => {
  if (!isOpen) {
    initializedFor.value = null
    return
  }
  initializeIfNeeded()
})

function addParent(option: Option): void {
  if (!draftParents.value.some((parent) => parent.id === option.id)) {
    draftParents.value.push({ id: option.id, name: option.name })
  }
}

function removeParent(id: number): void {
  draftParents.value = draftParents.value.filter((parent) => parent.id !== id)
}

function addPendingChild(option: Option): void {
  if (!pendingChildAdds.value.some((child) => child.id === option.id)) {
    pendingChildAdds.value.push(option)
  }
}

function removePendingChild(id: number): void {
  pendingChildAdds.value = pendingChildAdds.value.filter((child) => child.id !== id)
}

function detachChild(id: number): void {
  detachedChildIds.value.push(id)
}

function firstFieldError(prefix: string): string | undefined {
  for (const [key, messages] of Object.entries(errors.value)) {
    if (key === prefix || key.startsWith(`${prefix}.`)) return messages[0]
  }
  return undefined
}

const saveMutation = useMutation({
  mutationFn: async () => {
    const { data } = await api.put<Single<CorrespondenceItem>>(
      `/api/v1/correspondences/${props.correspondenceId}/relations`,
      {
        parent_ids: draftParents.value.map((parent) => parent.id),
        child_ids: [
          ...currentChildren.value.map((child) => child.id),
          ...pendingChildAdds.value.map((child) => child.id),
        ],
      },
    )
    return data.data
  },
  onSuccess: () => {
    toast.success('تم حفظ العلاقات')
    open.value = false
    void queryClient.invalidateQueries({ queryKey: ['correspondences'] })
    void queryClient.invalidateQueries({ queryKey: ['correspondence'] })
    void queryClient.invalidateQueries({ queryKey: ['correspondence-relations'] })
  },
  onError: (error) => {
    errors.value = fieldErrors(error)
    if (Object.keys(errors.value).length === 0) toast.error(errorMessage(error))
  },
})
</script>

<template>
  <Dialog v-model:open="open" title="إدارة العلاقات" content-class="max-w-3xl">
    <div v-if="query.isPending.value" class="space-y-2">
      <Skeleton v-for="i in 3" :key="i" class="h-24 w-full" />
    </div>

    <p
      v-else-if="query.isError.value"
      class="rounded-md border border-dashed px-3 py-6 text-center text-sm text-muted-foreground"
    >
      تعذّر تحميل العلاقات
    </p>

    <div v-else class="space-y-6">
      <div class="space-y-2">
        <Label>المراسلات الآباء</Label>

        <div
          v-for="parent in draftParents"
          :key="parent.id"
          class="flex items-center gap-2 rounded-md border px-3 py-2"
        >
          <span class="min-w-0 flex-1 break-words whitespace-pre-line text-sm">{{ parent.name }}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="shrink-0"
            aria-label="إزالة الأب"
            @click="removeParent(parent.id)"
          >
            <X class="size-4" />
          </Button>
        </div>

        <CorrespondenceParentsPicker
          :exclude-correspondence-id="props.correspondenceId ?? undefined"
          :exclude-ids="draftParents.map((parent) => parent.id)"
          @add="addParent"
        />

        <p class="text-xs text-muted-foreground">
          يمكن اختيار أكثر من مراسلة أب — يظهر المراسلة ضمن فروع كل أبٍ مرتبط به.
        </p>
        <FieldError :message="firstFieldError('parent_ids')" />
      </div>

      <div v-if="props.correspondenceId != null" class="space-y-2">
        <Label>المراسلات الأبناء</Label>

        <div
          v-for="child in currentChildren"
          :key="child.id"
          class="flex items-center gap-2 rounded-md border px-3 py-2"
        >
          <span class="min-w-0 flex-1 break-words whitespace-pre-line text-sm">{{ child.title }}</span>
          <span v-if="child.ref_no" class="shrink-0 text-xs text-muted-foreground">{{ child.ref_no }}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="shrink-0"
            aria-label="فصل الابن"
            @click="detachChild(child.id)"
          >
            <X class="size-4 text-destructive" />
          </Button>
        </div>

        <div
          v-for="child in pendingChildAdds"
          :key="`pending-${child.id}`"
          class="flex items-center gap-2 rounded-md border border-dashed px-3 py-2"
        >
          <span class="min-w-0 flex-1 break-words whitespace-pre-line text-sm">{{ child.name }}</span>
          <span class="shrink-0 text-xs text-muted-foreground">جديد</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="shrink-0"
            aria-label="إزالة"
            @click="removePendingChild(child.id)"
          >
            <X class="size-4" />
          </Button>
        </div>

        <CorrespondenceChildrenPicker
          :assignable-to="props.correspondenceId"
          :exclude-ids="[
            ...currentChildren.map((child) => child.id),
            ...pendingChildAdds.map((child) => child.id),
          ]"
          @add="addPendingChild"
        />

        <p v-if="currentChildren.length > 0 || pendingChildAdds.length > 0" class="text-xs text-muted-foreground">
          فصل ابنٍ يزيل علاقته بهذه المراسلة فقط؛ قد يبقى له آباء آخرون.
        </p>
        <p v-else class="text-xs text-muted-foreground">
          لا توجد مراسلات ابنة بعد — ابحث واختر مراسلات موجودة لتعيينها أبناءً لهذه المراسلة.
        </p>
        <FieldError :message="firstFieldError('child_ids')" />
      </div>

      <div class="flex items-center justify-end gap-2 pt-2">
        <Button type="button" variant="outline" @click="open = false">إلغاء</Button>
        <Button type="button" :disabled="saveMutation.isPending.value" @click="saveMutation.mutate()">
          حفظ العلاقات
        </Button>
      </div>
    </div>
  </Dialog>
</template>
