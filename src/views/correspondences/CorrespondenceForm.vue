<script setup lang="ts">
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import FieldError from '@/components/common/FieldError.vue'
import MultiSelect from '@/components/common/MultiSelect.vue'
import Button from '@/components/ui/button/Button.vue'
import Input from '@/components/ui/input/Input.vue'
import Label from '@/components/ui/label/Label.vue'
import PartySelect from '@/components/common/PartySelect.vue'
import Textarea from '@/components/ui/textarea/Textarea.vue'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { toKuwaitDateTimeLocal } from '@/lib/utils'
import { useProjectOptions, usePartyOptions, useTagOptions, useUserOptions } from '@/queries/options'
import { useAuthStore } from '@/stores/auth'
import type { CorrespondenceItem, Single } from '@/types/api'

const props = withDefaults(
  defineProps<{
    correspondence: CorrespondenceItem | null
    initialParents?: { id: number; title: string }[] | null
    initialType?: 'incoming' | 'outgoing'
    initialCreateDefaults?: {
      project_ids: number[]
      title: string
      from_id: number | null
      to_id: number | null
      tag_ids: number[]
      ref_no?: string | null
      party_ref_no?: string | null
      ref_date?: string | null
      party_ref_date?: string | null
      content?: string | null
      notes?: string | null
      follow_ids?: number[]
      alert_after?: number
    }
    compact?: boolean
    showCancel?: boolean
  }>(),
  { initialParents: null, compact: false, showCancel: true },
)

const emit = defineEmits<{ saved: []; cancel: [] }>()

const auth = useAuthStore()
const queryClient = useQueryClient()

const projectOptions = useProjectOptions()
const partyOptions = usePartyOptions()
const tagOptions = useTagOptions()
const userOptions = useUserOptions()

// Correspondences are scoped to the user's projects (superAdmin sees all), so the
// form must only offer projects whose correspondences the user can actually see.
const availableProjects = computed(() => {
  const all = projectOptions.data.value ?? []
  if (auth.hasPermission('correspondences.viewAll')) return all
  const mine = new Set<number>(auth.user?.project_ids ?? [])
  for (const id of props.correspondence?.project_ids ?? []) mine.add(id)
  return all.filter((option) => mine.has(option.id))
})

const errors = ref<Record<string, string[]>>({})

const form = reactive({
  project_ids: [] as number[],
  type: 'incoming' as 'incoming' | 'outgoing',
  from_id: undefined as string | undefined,
  to_id: undefined as string | undefined,
  title: '',
  ref_no: '',
  party_ref_no: '',
  alert_after: 0 as number,
  content: '',
  notes: '',
  ref_date: '',
  party_ref_date: '',
  created_at: '',
  follow_ids: [] as number[],
  tag_ids: [] as number[],
})

const ownPartyId = computed(() => (auth.user?.party_id ? String(auth.user.party_id) : undefined))

// The user's own party can never be the sender of an incoming
// document nor the receiver of an outgoing one, so it is excluded from
// the selectors (unless it is the document's current from/to value).
const partySelectOptions = computed(() =>
  (partyOptions.data.value ?? [])
    .filter((option) => {
      if (option.id !== auth.user?.party_id) return true
      return String(option.id) === form.from_id || String(option.id) === form.to_id
    })
    .map((option) => ({ value: String(option.id), label: option.name })),
)

function partyLabel(id: string | undefined): string | undefined {
  return partySelectOptions.value.find((option) => option.value === id)?.label
}

function initializeForm(correspondence: CorrespondenceItem | null): void {
  errors.value = {}
  if (correspondence) {
    form.project_ids = [...correspondence.project_ids]
    form.type = correspondence.type
    form.from_id = correspondence.from_id ? String(correspondence.from_id) : undefined
    form.to_id = correspondence.to_id ? String(correspondence.to_id) : undefined
    form.title = correspondence.title
    form.ref_no = correspondence.ref_no ?? ''
    form.party_ref_no = correspondence.party_ref_no ?? ''
    form.alert_after = correspondence.alert_after
    form.content = correspondence.content ?? ''
    form.notes = correspondence.notes ?? ''
    form.ref_date = correspondence.ref_date ?? ''
    form.party_ref_date = correspondence.party_ref_date ?? ''
    form.created_at = toKuwaitDateTimeLocal(correspondence.created_at)
    form.follow_ids = [...correspondence.follow_ids]
    form.tag_ids = [...correspondence.tag_ids]
  } else {
    const defaults = props.initialCreateDefaults
    form.project_ids = [...(defaults?.project_ids ?? [])]
    form.type = props.initialType ?? 'incoming'
    form.from_id = defaults?.from_id ? String(defaults.from_id) : undefined
    form.to_id = defaults?.to_id ? String(defaults.to_id) : undefined
    form.title = defaults?.title ?? ''
    form.ref_no = defaults?.ref_no ?? ''
    form.party_ref_no = defaults?.party_ref_no ?? ''
    form.alert_after = defaults?.alert_after ?? 7
    form.content = defaults?.content ?? ''
    form.notes = defaults?.notes ?? ''
    form.ref_date = defaults?.ref_date ?? ''
    form.party_ref_date = defaults?.party_ref_date ?? ''
    form.created_at = ''
    form.follow_ids = [...(defaults?.follow_ids ?? [])]
    form.tag_ids = [...(defaults?.tag_ids ?? [])]
  }
}

watch(
  () => props.correspondence,
  (correspondence) => initializeForm(correspondence),
  { immediate: true },
)

function payload() {
  const fromId = form.type === 'outgoing' ? ownPartyId.value : form.from_id
  const toId = form.type === 'incoming' ? ownPartyId.value : form.to_id
  return {
    project_ids: form.project_ids,
    type: form.type,
    from_id: fromId ? Number(fromId) : null,
    to_id: toId ? Number(toId) : null,
    subject: form.title,
    ref_no: form.ref_no || null,
    party_ref_no: form.party_ref_no || null,
    alert_after: Number(form.alert_after) || 0,
    content: form.content || null,
    notes: form.notes || null,
    ref_date: form.ref_date || null,
    party_ref_date: form.party_ref_date || null,
    follow_ids: form.follow_ids,
    tag_ids: form.tag_ids,
    ...(!props.correspondence ? { parent_ids: (props.initialParents ?? []).map((parent) => parent.id) } : {}),
    ...(props.correspondence && form.created_at ? { created_at: form.created_at } : {}),
  }
}

const saveMutation = useMutation({
  mutationFn: async () => {
    if (props.correspondence) {
      const { data } = await api.put<Single<CorrespondenceItem>>(`/api/v1/correspondences/${props.correspondence.id}`, payload())
      return data.data
    }
    const { data } = await api.post<Single<CorrespondenceItem>>('/api/v1/correspondences', payload())
    return data.data
  },
  onSuccess: () => {
    toast.success(props.correspondence ? 'تم تحديث المراسلة' : 'تم إنشاء المراسلة')
    void queryClient.invalidateQueries({ queryKey: ['correspondences'] })
    emit('saved')
  },
  onError: (error) => {
    errors.value = fieldErrors(error)
    if (Object.keys(errors.value).length === 0) toast.error(errorMessage(error))
  },
})
</script>

<template>
  <form class="flex min-h-0 flex-1 flex-col gap-4" @submit.prevent="saveMutation.mutate()">
    <div
      class="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto pe-1"
      :class="compact ? '' : 'sm:grid-cols-2'"
    >
      <div class="space-y-2" :class="compact ? '' : 'sm:col-span-2'">
        <Label>المشاريع</Label>
        <MultiSelect
          v-model="form.project_ids"
          :options="availableProjects.map((o) => ({ id: o.id, label: o.name }))"
          placeholder="اختر المشاريع…"
        />
        <FieldError :message="errors.project_ids?.[0]" />
      </div>

      <div v-if="form.type === 'incoming'" class="space-y-2" :class="compact ? '' : 'sm:col-span-2'">
        <Label>من جهة</Label>
        <PartySelect v-model="form.from_id" :selected-label="partyLabel(form.from_id)" :exclude-id="auth.user?.party_id ?? undefined" placeholder="اختر الجهة المرسلة" />
        <FieldError :message="errors.from_id?.[0]" />
      </div>
      <div v-else class="space-y-2" :class="compact ? '' : 'sm:col-span-2'">
        <Label>إلى جهة</Label>
        <PartySelect v-model="form.to_id" :selected-label="partyLabel(form.to_id)" :exclude-id="auth.user?.party_id ?? undefined" placeholder="اختر الجهة المستلمة" />
        <FieldError :message="errors.to_id?.[0]" />
      </div>

      <div class="space-y-2" :class="compact ? '' : 'sm:col-span-2'">
        <Label for="doc-title">الموضوع</Label>
        <Textarea id="doc-title" v-model="form.title" :class="compact ? 'max-h-32 overflow-y-auto' : ''" />
        <FieldError :message="errors.subject?.[0]" />
      </div>
      <div class="space-y-2 border-t pt-4" :class="compact ? '' : 'sm:col-span-2'">
        <h4 class="text-sm font-semibold text-muted-foreground">المراجع والتواريخ</h4>
      </div>

      <div class="space-y-2">
        <Label for="doc-ref-no">الإشارة</Label>
        <Input id="doc-ref-no" v-model="form.ref_no" />
        <FieldError :message="errors.ref_no?.[0]" />
      </div>
      <div class="space-y-2">
        <Label for="doc-ref-date">تاريخ الإشارة</Label>
        <Input id="doc-ref-date" v-model="form.ref_date" type="date" />
        <FieldError :message="errors.ref_date?.[0]" />
      </div>
      <div class="space-y-2">
        <Label for="doc-party-ref-no">إشارة الجهة</Label>
        <Input id="doc-party-ref-no" v-model="form.party_ref_no" />
        <FieldError :message="errors.party_ref_no?.[0]" />
      </div>
      <div class="space-y-2">
        <Label for="doc-party-ref-date">تاريخ إشارة الجهة</Label>
        <Input id="doc-party-ref-date" v-model="form.party_ref_date" type="date" />
        <FieldError :message="errors.party_ref_date?.[0]" />
      </div>
      <div class="space-y-2">
        <Label for="doc-alert">التنبيه بعد (يوم)</Label>
        <Input id="doc-alert" v-model="form.alert_after" type="number" min="0" />
        <FieldError :message="errors.alert_after?.[0]" />
      </div>
      <div v-if="correspondence" class="space-y-2">
        <Label for="doc-created-at">تاريخ الإنشاء</Label>
        <Input id="doc-created-at" v-model="form.created_at" type="datetime-local" />
        <FieldError :message="errors.created_at?.[0]" />
      </div>
      <div class="space-y-2 border-t pt-4" :class="compact ? '' : 'sm:col-span-2'">
        <h4 class="text-sm font-semibold text-muted-foreground">التصنيف والمتابعة</h4>
      </div>

      <div class="space-y-2">
        <Label>مسؤولي المتابعة</Label>
        <MultiSelect
          v-model="form.follow_ids"
          :options="(userOptions.data.value ?? []).map((o) => ({ id: o.id, label: o.name }))"
          placeholder="اختر مسؤولي متابعة…"
        />
        <FieldError :message="errors.follow_ids?.[0]" />
      </div>
      <div class="space-y-2">
        <Label>التصنيفات</Label>
        <MultiSelect
          v-model="form.tag_ids"
          :options="(tagOptions.data.value ?? []).map((o) => ({ id: o.id, label: o.name }))"
          placeholder="اختر تصنيفات…"
        />
        <FieldError :message="errors.tag_ids?.[0]" />
      </div>

      <div class="space-y-2 border-t pt-4" :class="compact ? '' : 'sm:col-span-2'">
        <h4 class="text-sm font-semibold text-muted-foreground">المحتوى والملاحظات</h4>
      </div>

      <div class="space-y-2">
        <Label for="doc-content">المحتوى</Label>
        <Textarea id="doc-content" v-model="form.content" :class="compact ? 'max-h-32 overflow-y-auto' : ''" />
        <FieldError :message="errors.content?.[0]" />
      </div>
      <div class="space-y-2">
        <Label for="doc-notes">ملاحظات</Label>
        <Textarea id="doc-notes" v-model="form.notes" :class="compact ? 'max-h-32 overflow-y-auto' : ''" />
        <FieldError :message="errors.notes?.[0]" />
      </div>

    </div>

    <div class="flex shrink-0 items-center justify-end gap-2 border-t pt-4">
      <Button v-if="showCancel" type="button" variant="outline" @click="emit('cancel')">إلغاء</Button>
      <Button type="submit" :disabled="saveMutation.isPending.value">
        {{ correspondence ? 'حفظ التعديلات' : 'إنشاء المراسلة' }}
      </Button>
    </div>
  </form>
</template>
