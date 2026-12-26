<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-vue-next'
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
import Select from '@/components/ui/select/Select.vue'
import Skeleton from '@/components/ui/skeleton/Skeleton.vue'
import Textarea from '@/components/ui/textarea/Textarea.vue'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { cn, kuwaitTodayKey, kuwaitTodayParts } from '@/lib/utils'
import { addMonths, buildCalendarCells, monthLabel, WEEKDAY_LABELS } from '@/composables/useCalendar'
import { useUserOptions } from '@/queries/options'
import { useAuthStore } from '@/stores/auth'
import type { Single, Vacation } from '@/types/api'

const auth = useAuthStore()
const queryClient = useQueryClient()
const canWrite = computed(() => auth.hasPermission(['vacations.create', 'vacations.update']))

const today = kuwaitTodayParts()
const year = ref(today.year)
const month = ref(today.month)

const cells = computed(() => buildCalendarCells(year.value, month.value))

const { data: vacations, isPending, isError } = useQuery({
  queryKey: ['vacations', year, month],
  queryFn: async () => {
    const { data } = await api.get<{ data: Vacation[] }>('/api/v1/vacations', {
      params: { month: month.value, year: year.value },
    })
    return data.data
  },
})

const userOptions = useUserOptions()
const userNameById = computed(() => {
  const map = new Map<number, string>()
  for (const option of userOptions.data.value ?? []) map.set(option.id, option.name)
  return map
})

function vacationsOn(dateKey: string): Vacation[] {
  return (vacations.value ?? []).filter((vacation) => {
    const start = vacation.formatted_start_date ?? vacation.start_date
    const end = vacation.formatted_end_date ?? vacation.end_date
    return start <= dateKey && dateKey <= end
  })
}

function shift(delta: number): void {
  const next = addMonths(year.value, month.value, delta)
  year.value = next.year
  month.value = next.month
}

const dialogOpen = ref(false)
const dialogMode = ref<'create' | 'edit' | 'view'>('create')
const editing = ref<Vacation | null>(null)
const errors = ref<Record<string, string[]>>({})
const form = reactive({
  user_id: undefined as string | undefined,
  start_date: '',
  end_date: '',
  reason: '',
  type: 'annual',
})

const isReadonly = computed(() => dialogMode.value === 'view')

function resetForm(dateKey = kuwaitTodayKey()): void {
  form.user_id = undefined
  form.start_date = dateKey
  form.end_date = dateKey
  form.reason = ''
  form.type = 'annual'
}

function openCreate(dateKey?: string): void {
  if (!canWrite.value) return
  dialogMode.value = 'create'
  editing.value = null
  errors.value = {}
  resetForm(dateKey)
  dialogOpen.value = true
}

function openVacation(vacation: Vacation): void {
  dialogMode.value = canWrite.value ? 'edit' : 'view'
  editing.value = vacation
  errors.value = {}
  form.user_id = String(vacation.user_id)
  form.start_date = vacation.formatted_start_date ?? vacation.start_date
  form.end_date = vacation.formatted_end_date ?? vacation.end_date
  form.reason = vacation.reason ?? ''
  form.type = vacation.type
  dialogOpen.value = true
}

const saveMutation = useMutation({
  mutationFn: async () => {
    const payload = {
      user_id: form.user_id ? Number(form.user_id) : undefined,
      start_date: form.start_date,
      end_date: form.end_date,
      reason: form.reason || null,
      type: form.type || null,
    }
    if (editing.value) {
      const { data } = await api.put<Single<Vacation>>(`/api/v1/vacations/${editing.value.id}`, payload)
      return data.data
    }
    const { data } = await api.post<Single<Vacation>>('/api/v1/vacations', payload)
    return data.data
  },
  onSuccess: () => {
    toast.success(editing.value ? 'تم تحديث الإجازة' : 'تم إنشاء الإجازة')
    dialogOpen.value = false
    void queryClient.invalidateQueries({ queryKey: ['vacations'] })
  },
  onError: (error) => {
    errors.value = fieldErrors(error)
    if (Object.keys(errors.value).length === 0) toast.error(errorMessage(error))
  },
})

const confirmDelete = ref(false)
const deleteMutation = useMutation({
  mutationFn: async (vacation: Vacation) => {
    await api.delete(`/api/v1/vacations/${vacation.id}`)
  },
  onSuccess: () => {
    toast.success('تم حذف الإجازة')
    confirmDelete.value = false
    dialogOpen.value = false
    void queryClient.invalidateQueries({ queryKey: ['vacations'] })
  },
  onError: (error) => toast.error(errorMessage(error)),
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="الإجازات" description="إجازات الموظفين على التقويم الشهري">
      <template #actions>
        <Button v-if="canWrite" @click="openCreate()">
          <Plus class="size-4" />
          إجازة جديدة
        </Button>
      </template>
    </PageHeader>

    <div class="flex items-center justify-between gap-3">
      <Button variant="outline" size="icon" aria-label="الشهر السابق" @click="shift(-1)">
        <ChevronRight class="size-4" />
      </Button>
      <h2 class="text-lg font-bold">{{ monthLabel(year, month) }}</h2>
      <Button variant="outline" size="icon" aria-label="الشهر التالي" @click="shift(1)">
        <ChevronLeft class="size-4" />
      </Button>
    </div>

    <div v-if="isPending">
      <Skeleton class="h-96 w-full" />
    </div>
    <EmptyState v-else-if="isError" title="تعذّر تحميل الإجازات" message="تحقق من الاتصال بالخادم ثم حاول مرة أخرى." :retry="() => queryClient.invalidateQueries()" />

    <div v-else class="overflow-hidden rounded-lg border bg-card">
      <div class="grid grid-cols-7 border-b bg-muted/50 text-center text-xs font-semibold text-muted-foreground sm:text-sm">
        <div v-for="day in WEEKDAY_LABELS" :key="day" class="py-2">{{ day }}</div>
      </div>
      <div class="grid grid-cols-7">
        <div
          v-for="cell in cells"
          :key="cell.date"
          :class="
            cn(
              'min-h-16 border-b border-e p-1 sm:min-h-24 sm:p-2 [&:nth-child(7n)]:border-e-0',
              !cell.inMonth && 'bg-muted/30 text-muted-foreground',
              cell.isToday && 'bg-primary/5',
              canWrite && 'cursor-pointer hover:bg-accent/50',
            )
          "
          @click="canWrite && openCreate(cell.date)"
        >
          <p :class="cn('mb-1 text-xs font-semibold sm:text-sm', cell.isToday && 'text-primary')">
            {{ cell.day }}
          </p>
          <div class="space-y-1">
            <button
              v-for="vacation in vacationsOn(cell.date)"
              :key="vacation.id"
              type="button"
              :class="
                cn(
                  'block h-5 w-full truncate bg-emerald-500/20 px-1 text-start text-[11px] font-medium text-emerald-700 dark:text-emerald-300 sm:text-xs',
                  (vacation.formatted_start_date ?? vacation.start_date) === cell.date && 'rounded-s-md',
                  (vacation.formatted_end_date ?? vacation.end_date) === cell.date && 'rounded-e-md',
                )
              "
              @click.stop="openVacation(vacation)"
            >
              {{ (vacation.formatted_start_date ?? vacation.start_date) === cell.date ? userNameById.get(vacation.user_id) ?? 'إجازة' : '' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <Dialog
      v-model:open="dialogOpen"
      :title="dialogMode === 'create' ? 'إجازة جديدة' : dialogMode === 'edit' ? 'تعديل إجازة' : 'تفاصيل الإجازة'"
    >
      <form class="space-y-4" @submit.prevent="saveMutation.mutate()">
        <div class="space-y-2">
          <Label>الموظف</Label>
          <Select
            v-model="form.user_id"
            :options="(userOptions.data.value ?? []).map((o) => ({ value: String(o.id), label: o.name }))"
            placeholder="اختر الموظف"
            :disabled="isReadonly"
          />
          <FieldError :message="errors.user_id?.[0]" />
        </div>
        <div class="grid grid-cols-2 gap-2 sm:gap-3">
          <div class="min-w-0 space-y-2">
            <Label for="vacation-start">من تاريخ</Label>
            <Input id="vacation-start" v-model="form.start_date" type="date" :disabled="isReadonly" />
            <FieldError :message="errors.start_date?.[0]" />
          </div>
          <div class="space-y-2">
            <Label for="vacation-end">إلى تاريخ</Label>
            <Input id="vacation-end" v-model="form.end_date" type="date" :disabled="isReadonly" />
            <FieldError :message="errors.end_date?.[0]" />
          </div>
        </div>
        <div class="space-y-2">
          <Label for="vacation-type">النوع</Label>
          <Input id="vacation-type" v-model="form.type" :disabled="isReadonly" />
          <FieldError :message="errors.type?.[0]" />
        </div>
        <div class="space-y-2">
          <Label for="vacation-reason">السبب</Label>
          <Textarea id="vacation-reason" v-model="form.reason" :disabled="isReadonly" />
          <FieldError :message="errors.reason?.[0]" />
        </div>

        <div class="flex items-center gap-2 pt-2">
          <Button v-if="editing && dialogMode === 'edit'" type="button" variant="destructive" @click="confirmDelete = true">
            <Trash2 class="size-4" />
            حذف
          </Button>
          <span class="flex-1" />
          <Button type="button" variant="outline" @click="dialogOpen = false">
            {{ isReadonly ? 'إغلاق' : 'إلغاء' }}
          </Button>
          <Button v-if="!isReadonly" type="submit" :disabled="saveMutation.isPending.value">
            {{ editing ? 'حفظ التعديلات' : 'إنشاء الإجازة' }}
          </Button>
        </div>
      </form>
    </Dialog>

    <ConfirmDialog
      :open="confirmDelete"
      title="حذف الإجازة"
      message="سيتم حذف الإجازة نهائياً. هل أنت متأكد؟"
      confirm-label="حذف"
      destructive
      :loading="deleteMutation.isPending.value"
      @update:open="confirmDelete = $event"
      @confirm="editing && deleteMutation.mutate(editing)"
    />
  </div>
</template>
