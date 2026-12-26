<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Check, Pencil, Plus, Printer, Search, Star, Trash2, X } from 'lucide-vue-next'
import { computed, reactive, ref } from 'vue'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FieldError from '@/components/common/FieldError.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import Button from '@/components/ui/button/Button.vue'
import Dialog from '@/components/ui/dialog/Dialog.vue'
import Input from '@/components/ui/input/Input.vue'
import Label from '@/components/ui/label/Label.vue'
import Skeleton from '@/components/ui/skeleton/Skeleton.vue'
import Switch from '@/components/ui/switch/Switch.vue'
import Table from '@/components/ui/table/Table.vue'
import TableBody from '@/components/ui/table/TableBody.vue'
import TableCell from '@/components/ui/table/TableCell.vue'
import TableHead from '@/components/ui/table/TableHead.vue'
import TableHeader from '@/components/ui/table/TableHeader.vue'
import TableRow from '@/components/ui/table/TableRow.vue'
import Textarea from '@/components/ui/textarea/Textarea.vue'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { cn, formatDate, kuwaitTodayKey } from '@/lib/utils'
import { useProjectOptions } from '@/queries/options'
import { useAuthStore } from '@/stores/auth'
import type { ActionItem, InfoItem, Option, Single } from '@/types/api'

const auth = useAuthStore()
const queryClient = useQueryClient()
const canManageInfos = computed(() => auth.hasPermission('infos.update'))

const projectOptions = useProjectOptions()
const projectSearch = ref('')
const selectedProject = ref<Option | null>(null)

const filteredProjects = computed(() => {
  const q = projectSearch.value.trim().toLowerCase()
  const options = projectOptions.data.value ?? []
  return q ? options.filter((option) => option.name.toLowerCase().includes(q)) : options
})

const infosQuery = useQuery({
  queryKey: computed(() => ['project-infos', selectedProject.value?.id]),
  queryFn: async () => {
    const { data } = await api.get<{ data: InfoItem[] }>(`/api/v1/projects/${selectedProject.value!.id}/infos`)
    return data.data
  },
  enabled: computed(() => selectedProject.value !== null),
})

const actionsQuery = useQuery({
  queryKey: computed(() => ['project-actions', selectedProject.value?.id]),
  queryFn: async () => {
    const { data } = await api.get<{ data: ActionItem[] }>(`/api/v1/projects/${selectedProject.value!.id}/actions`)
    return data.data
  },
  enabled: computed(() => selectedProject.value !== null),
})

function printReport(): void {
  window.print()
}

function invalidateProjectData(): void {
  void queryClient.invalidateQueries({ queryKey: ['project-infos'] })
  void queryClient.invalidateQueries({ queryKey: ['project-actions'] })
}

// ---------- Infos (inline editing) ----------
const editingInfoId = ref<number | null>(null)
const infoDraft = reactive({ key: '', value: '' })
const newInfo = reactive({ key: '', value: '' })
const infoErrors = ref<Record<string, string[]>>({})

function startEditInfo(info: InfoItem): void {
  editingInfoId.value = info.id
  infoDraft.key = info.key
  infoDraft.value = info.value
}

const saveInfoMutation = useMutation({
  mutationFn: async (info: InfoItem) => {
    const { data } = await api.put<Single<InfoItem>>(
      `/api/v1/projects/${info.project_id}/infos/${info.id}`,
      { ...infoDraft },
    )
    return data.data
  },
  onSuccess: () => {
    editingInfoId.value = null
    invalidateProjectData()
  },
  onError: (error) => toast.error(errorMessage(error)),
})

const addInfoMutation = useMutation({
  mutationFn: async () => {
    const { data } = await api.post<Single<InfoItem>>(
      `/api/v1/projects/${selectedProject.value!.id}/infos`,
      { ...newInfo },
    )
    return data.data
  },
  onSuccess: () => {
    newInfo.key = ''
    newInfo.value = ''
    infoErrors.value = {}
    invalidateProjectData()
  },
  onError: (error) => {
    infoErrors.value = fieldErrors(error)
    if (Object.keys(infoErrors.value).length === 0) toast.error(errorMessage(error))
  },
})

const deletingInfo = ref<InfoItem | null>(null)
const deleteInfoMutation = useMutation({
  mutationFn: async (info: InfoItem) => {
    await api.delete(`/api/v1/projects/${info.project_id}/infos/${info.id}`)
  },
  onSuccess: () => {
    toast.success('تم حذف المعلومة')
    deletingInfo.value = null
    invalidateProjectData()
  },
  onError: (error) => toast.error(errorMessage(error)),
})

// ---------- Actions ----------
const actionDialogOpen = ref(false)
const editingAction = ref<ActionItem | null>(null)
const actionErrors = ref<Record<string, string[]>>({})
const actionForm = reactive({
  date: '',
  authority: '',
  description: '',
  notes: '',
  is_milestone: false,
})

function openCreateAction(): void {
  editingAction.value = null
  actionErrors.value = {}
  actionForm.date = kuwaitTodayKey()
  actionForm.authority = ''
  actionForm.description = ''
  actionForm.notes = ''
  actionForm.is_milestone = false
  actionDialogOpen.value = true
}

function openEditAction(action: ActionItem): void {
  editingAction.value = action
  actionErrors.value = {}
  actionForm.date = action.date
  actionForm.authority = action.authority ?? ''
  actionForm.description = action.description ?? ''
  actionForm.notes = action.notes ?? ''
  actionForm.is_milestone = action.is_milestone
  actionDialogOpen.value = true
}

const saveActionMutation = useMutation({
  mutationFn: async () => {
    const payload = {
      date: actionForm.date,
      authority: actionForm.authority || null,
      description: actionForm.description || null,
      notes: actionForm.notes || null,
      is_milestone: actionForm.is_milestone,
    }
    if (editingAction.value) {
      const { data } = await api.put<Single<ActionItem>>(
        `/api/v1/projects/${editingAction.value.project_id}/actions/${editingAction.value.id}`,
        payload,
      )
      return data.data
    }
    const { data } = await api.post<Single<ActionItem>>(
      `/api/v1/projects/${selectedProject.value!.id}/actions`,
      payload,
    )
    return data.data
  },
  onSuccess: () => {
    toast.success(editingAction.value ? 'تم تحديث الإجراء' : 'تم إنشاء الإجراء')
    actionDialogOpen.value = false
    invalidateProjectData()
  },
  onError: (error) => {
    actionErrors.value = fieldErrors(error)
    if (Object.keys(actionErrors.value).length === 0) toast.error(errorMessage(error))
  },
})

const deletingAction = ref<ActionItem | null>(null)
const deleteActionMutation = useMutation({
  mutationFn: async (action: ActionItem) => {
    await api.delete(`/api/v1/projects/${action.project_id}/actions/${action.id}`)
  },
  onSuccess: () => {
    toast.success('تم حذف الإجراء')
    deletingAction.value = null
    invalidateProjectData()
  },
  onError: (error) => toast.error(errorMessage(error)),
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="تقارير المشاريع" description="بطاقة معلومات المشروع وأهم الإجراءات">
      <template #actions>
        <Button variant="outline" :disabled="!selectedProject" class="print:hidden" @click="printReport">
          <Printer class="size-4" />
          طباعة التقرير
        </Button>
      </template>
    </PageHeader>

    <div class="grid gap-6 lg:grid-cols-[20rem_1fr]">
      <aside class="space-y-3 print:hidden">
        <div class="relative">
          <Search class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input v-model="projectSearch" placeholder="بحث في المشاريع…" class="ps-9" />
        </div>
        <div class="max-h-[32rem] space-y-1 overflow-y-auto rounded-lg border bg-card p-2">
          <p v-if="projectOptions.isPending.value" class="px-2 py-3 text-sm text-muted-foreground">جارٍ التحميل…</p>
          <button
            v-for="project in filteredProjects"
            :key="project.id"
            type="button"
            :class="
              cn(
                'block w-full truncate rounded-md px-3 py-2 text-start text-sm font-medium hover:bg-accent',
                selectedProject?.id === project.id && 'bg-primary/10 text-primary ring-1 ring-primary/40',
              )
            "
            @click="selectedProject = project"
          >
            {{ project.name }}
          </button>
          <p v-if="!projectOptions.isPending.value && filteredProjects.length === 0" class="px-2 py-3 text-sm text-muted-foreground">
            لا توجد مشاريع مطابقة
          </p>
        </div>
      </aside>

      <EmptyState
        v-if="!selectedProject"
        title="اختر مشروعاً لعرض تقريره"
        message="حدّد مشروعاً من القائمة لعرض معلوماته وإجراءاته."
      />

      <div v-else class="space-y-6 rounded-lg border bg-card p-4 shadow-sm print:border-0 print:shadow-none sm:p-6">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">مشروع</p>
          <h2 class="text-xl font-bold">{{ selectedProject.name }}</h2>
        </div>

        <section class="space-y-3">
          <h3 class="font-semibold">المعلومات</h3>

          <div v-if="infosQuery.isPending.value" class="space-y-2">
            <Skeleton class="h-10 w-full" />
            <Skeleton class="h-10 w-full" />
          </div>
          <p v-else-if="(infosQuery.data.value?.length ?? 0) === 0" class="text-sm text-muted-foreground">
            لا توجد معلومات مسجلة لهذا المشروع بعد.
          </p>
          <div v-else class="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader class="bg-muted/50">
                <TableRow>
                  <TableHead>البند</TableHead>
                  <TableHead>القيمة</TableHead>
                  <TableHead v-if="canManageInfos" class="w-28 text-end print:hidden">إجراءات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow v-for="info in infosQuery.data.value" :key="info.id">
                  <template v-if="editingInfoId === info.id">
                    <TableCell>
                      <Input v-model="infoDraft.key" />
                    </TableCell>
                    <TableCell>
                      <div class="flex items-center gap-1 print:hidden">
                        <Input v-model="infoDraft.value" class="flex-1" />
                        <Button size="icon" variant="ghost" aria-label="حفظ" @click="saveInfoMutation.mutate(info)">
                          <Check class="size-4" />
                        </Button>
                        <Button size="icon" variant="ghost" aria-label="إلغاء" @click="editingInfoId = null">
                          <X class="size-4" />
                        </Button>
                      </div>
                      <span class="hidden print:block">{{ infoDraft.value }}</span>
                    </TableCell>
                    <TableCell v-if="canManageInfos" class="print:hidden" />
                  </template>
                  <template v-else>
                    <TableCell class="whitespace-pre-line font-medium">{{ info.key }}</TableCell>
                    <TableCell class="whitespace-pre-line">{{ info.value }}</TableCell>
                    <TableCell v-if="canManageInfos" class="print:hidden">
                      <div class="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label="تعديل" @click="startEditInfo(info)">
                          <Pencil class="size-4" />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label="حذف" @click="deletingInfo = info">
                          <Trash2 class="size-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </template>
                </TableRow>
              </TableBody>
            </Table>
          </div>

          <form
            v-if="canManageInfos"
            class="grid items-end gap-2 rounded-lg border border-dashed p-3 print:hidden sm:grid-cols-[1fr_1fr_auto]"
            @submit.prevent="addInfoMutation.mutate()"
          >
            <div class="space-y-1">
              <Label for="new-info-key">بند جديد</Label>
              <Input id="new-info-key" v-model="newInfo.key" />
              <FieldError :message="infoErrors.key?.[0]" />
            </div>
            <div class="space-y-1">
              <Label for="new-info-value">القيمة</Label>
              <Input id="new-info-value" v-model="newInfo.value" />
              <FieldError :message="infoErrors.value?.[0]" />
            </div>
            <Button type="submit" size="sm" :disabled="addInfoMutation.isPending.value">
              <Plus class="size-4" />
              إضافة
            </Button>
          </form>
        </section>

        <section class="space-y-3">
          <div class="flex items-center justify-between gap-3">
            <h3 class="font-semibold">الإجراءات</h3>
            <Button v-if="canManageInfos" size="sm" class="print:hidden" @click="openCreateAction">
              <Plus class="size-4" />
              إجراء جديد
            </Button>
          </div>

          <div v-if="actionsQuery.isPending.value" class="space-y-2">
            <Skeleton class="h-10 w-full" />
            <Skeleton class="h-10 w-full" />
          </div>
          <p v-else-if="(actionsQuery.data.value?.length ?? 0) === 0" class="text-sm text-muted-foreground">
            لا توجد إجراءات مسجلة لهذا المشروع بعد.
          </p>
          <div v-else class="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader class="bg-muted/50">
                <TableRow>
                  <TableHead>التاريخ</TableHead>
                  <TableHead>الجهة</TableHead>
                  <TableHead>الوصف</TableHead>
                  <TableHead>ملاحظات</TableHead>
                  <TableHead class="print:hidden">المنشئ</TableHead>
                  <TableHead v-if="canManageInfos" class="w-24 text-end print:hidden">إجراءات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow v-for="action in actionsQuery.data.value" :key="action.id">
                  <TableCell class="whitespace-nowrap">
                    <span class="inline-flex items-center gap-1">
                      <Star v-if="action.is_milestone" class="size-3.5 fill-amber-500 text-amber-500" />
                      {{ formatDate(action.date) }}
                    </span>
                  </TableCell>
                  <TableCell>{{ action.authority ?? '—' }}</TableCell>
                  <TableCell class="whitespace-pre-line">{{ action.description ?? '—' }}</TableCell>
                  <TableCell class="whitespace-pre-line">{{ action.notes ?? '—' }}</TableCell>
                  <TableCell class="print:hidden">{{ action.creator?.name ?? '—' }}</TableCell>
                  <TableCell v-if="canManageInfos" class="print:hidden">
                    <div class="flex items-center justify-end gap-1">
                      <Button v-if="action.can_edit" variant="ghost" size="icon" aria-label="تعديل" @click="openEditAction(action)">
                        <Pencil class="size-4" />
                      </Button>
                      <Button v-if="action.can_delete" variant="ghost" size="icon" aria-label="حذف" @click="deletingAction = action">
                        <Trash2 class="size-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </section>
      </div>
    </div>

    <Dialog v-model:open="actionDialogOpen" :title="editingAction ? 'تعديل إجراء' : 'إجراء جديد'">
      <form class="space-y-4" @submit.prevent="saveActionMutation.mutate()">
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="space-y-2">
            <Label for="action-date">التاريخ</Label>
            <Input id="action-date" v-model="actionForm.date" type="date" />
            <FieldError :message="actionErrors.date?.[0]" />
          </div>
          <div class="space-y-2">
            <Label for="action-authority">الجهة / السلطة</Label>
            <Input id="action-authority" v-model="actionForm.authority" />
            <FieldError :message="actionErrors.authority?.[0]" />
          </div>
        </div>
        <div class="space-y-2">
          <Label for="action-description">الوصف</Label>
          <Textarea id="action-description" v-model="actionForm.description" />
          <FieldError :message="actionErrors.description?.[0]" />
        </div>
        <div class="space-y-2">
          <Label for="action-notes">ملاحظات</Label>
          <Textarea id="action-notes" v-model="actionForm.notes" />
        </div>
        <label class="flex items-center gap-3 text-sm font-medium">
          <Switch v-model="actionForm.is_milestone" />
          <Star class="size-4 fill-amber-500 text-amber-500" />
          محطة مهمة (Milestone)
        </label>
        <div class="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="outline" @click="actionDialogOpen = false">إلغاء</Button>
          <Button type="submit" :disabled="saveActionMutation.isPending.value">
            {{ editingAction ? 'حفظ التعديلات' : 'إنشاء الإجراء' }}
          </Button>
        </div>
      </form>
    </Dialog>

    <ConfirmDialog
      :open="deletingInfo !== null"
      title="حذف المعلومة"
      message="سيتم حذف هذه المعلومة نهائياً. هل أنت متأكد؟"
      confirm-label="حذف"
      destructive
      :loading="deleteInfoMutation.isPending.value"
      @update:open="(value) => { if (!value) deletingInfo = null }"
      @confirm="deletingInfo && deleteInfoMutation.mutate(deletingInfo)"
    />

    <ConfirmDialog
      :open="deletingAction !== null"
      title="حذف الإجراء"
      message="سيتم حذف هذا الإجراء نهائياً. هل أنت متأكد؟"
      confirm-label="حذف"
      destructive
      :loading="deleteActionMutation.isPending.value"
      @update:open="(value) => { if (!value) deletingAction = null }"
      @confirm="deletingAction && deleteActionMutation.mutate(deletingAction)"
    />
  </div>
</template>
