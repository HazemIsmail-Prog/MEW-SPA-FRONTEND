<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ChevronLeft, ChevronRight, List, LayoutGrid, Plus, Trash2 } from 'lucide-vue-next'
import { computed, reactive, ref } from 'vue'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FieldError from '@/components/common/FieldError.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import MultiSelect from '@/components/common/MultiSelect.vue'
import Badge from '@/components/ui/badge/Badge.vue'
import Button from '@/components/ui/button/Button.vue'
import Dialog from '@/components/ui/dialog/Dialog.vue'
import Input from '@/components/ui/input/Input.vue'
import Label from '@/components/ui/label/Label.vue'
import Skeleton from '@/components/ui/skeleton/Skeleton.vue'
import Textarea from '@/components/ui/textarea/Textarea.vue'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { cn, formatDate, kuwaitTodayKey, kuwaitTodayParts } from '@/lib/utils'
import { addMonths, buildCalendarCells, monthLabel, WEEKDAY_LABELS } from '@/composables/useCalendar'
import { useProjectOptions, useMeetingLocations } from '@/queries/options'
import { useAuthStore } from '@/stores/auth'
import type { Meeting, Single } from '@/types/api'

const auth = useAuthStore()
const queryClient = useQueryClient()
const canWrite = computed(() => auth.hasPermission(['meetings.create', 'meetings.update']))

const today = kuwaitTodayParts()
const year = ref(today.year)
const month = ref(today.month)
const viewMode = ref<'calendar' | 'list'>('calendar')

const cells = computed(() => buildCalendarCells(year.value, month.value))

const { data: meetings, isPending, isError } = useQuery({
  queryKey: ['meetings', year, month],
  queryFn: async () => {
    const { data } = await api.get<{ data: Meeting[] }>('/api/v1/meetings', {
      params: { month: month.value, year: year.value },
    })
    return data.data
  },
})

const meetingsByDate = computed(() => {
  const map = new Map<string, Meeting[]>()
  for (const meeting of meetings.value ?? []) {
    const key = meeting.formatted_date ?? meeting.date
    const list = map.get(key) ?? []
    list.push(meeting)
    map.set(key, list)
  }
  return map
})

// The API returns the previous/current/next month window so the calendar grid
// can show adjacent-month days. The list view must show only the selected month.
const monthMeetings = computed(() => {
  const prefix = `${year.value}-${String(month.value).padStart(2, '0')}-`
  return (meetings.value ?? []).filter((meeting) =>
    (meeting.formatted_date ?? meeting.date ?? '').startsWith(prefix),
  )
})

const projectOptions = useProjectOptions()
const locations = useMeetingLocations()
const projectNameById = computed(() => {
  const map = new Map<number, string>()
  for (const option of projectOptions.data.value ?? []) map.set(option.id, option.name)
  return map
})

function shift(delta: number): void {
  const next = addMonths(year.value, month.value, delta)
  year.value = next.year
  month.value = next.month
}

const dialogOpen = ref(false)
const dialogMode = ref<'create' | 'edit' | 'view'>('create')
const editing = ref<Meeting | null>(null)
const errors = ref<Record<string, string[]>>({})
const form = reactive({
  title: '',
  date: '',
  start_time: '10:00',
  end_time: '',
  location: '',
  attendees: '',
  notes: '',
  agenda: '',
  project_ids: [] as number[],
})

function resetForm(dateKey = kuwaitTodayKey()): void {
  form.title = ''
  form.date = dateKey
  form.start_time = '10:00'
  form.end_time = ''
  form.location = ''
  form.attendees = ''
  form.notes = ''
  form.agenda = ''
  form.project_ids = []
}

function openCreate(dateKey?: string): void {
  if (!canWrite.value) return
  dialogMode.value = 'create'
  editing.value = null
  errors.value = {}
  resetForm(dateKey)
  dialogOpen.value = true
}

function openMeeting(meeting: Meeting): void {
  dialogMode.value = canWrite.value ? 'edit' : 'view'
  editing.value = meeting
  errors.value = {}
  form.title = meeting.title
  form.date = meeting.formatted_date ?? meeting.date
  form.start_time = meeting.formatted_start_time ?? ''
  form.end_time = meeting.formatted_end_time ?? ''
  form.location = meeting.location ?? ''
  form.attendees = meeting.attendees ?? ''
  form.notes = meeting.notes ?? ''
  form.agenda = meeting.agenda ?? ''
  form.project_ids = [...meeting.project_ids]
  dialogOpen.value = true
}

const isReadonly = computed(() => dialogMode.value === 'view')

const saveMutation = useMutation({
  mutationFn: async () => {
    const payload = {
      title: form.title,
      date: form.date,
      start_time: form.start_time,
      end_time: form.end_time || null,
      location: form.location,
      attendees: form.attendees || null,
      notes: form.notes || null,
      agenda: form.agenda || null,
      project_ids: form.project_ids,
    }
    if (editing.value) {
      const { data } = await api.put<Single<Meeting>>(`/api/v1/meetings/${editing.value.id}`, payload)
      return data.data
    }
    const { data } = await api.post<Single<Meeting>>('/api/v1/meetings', payload)
    return data.data
  },
  onSuccess: () => {
    toast.success(editing.value ? 'تم تحديث الاجتماع' : 'تم إنشاء الاجتماع')
    dialogOpen.value = false
    void queryClient.invalidateQueries({ queryKey: ['meetings'] })
  },
  onError: (error) => {
    errors.value = fieldErrors(error)
    if (Object.keys(errors.value).length === 0) toast.error(errorMessage(error))
  },
})

const confirmDelete = ref(false)
const deleteMutation = useMutation({
  mutationFn: async (meeting: Meeting) => {
    await api.delete(`/api/v1/meetings/${meeting.id}`)
  },
  onSuccess: () => {
    toast.success('تم حذف الاجتماع')
    confirmDelete.value = false
    dialogOpen.value = false
    void queryClient.invalidateQueries({ queryKey: ['meetings'] })
  },
  onError: (error) => toast.error(errorMessage(error)),
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="الاجتماعات" description="جدول الاجتماعات الشهري">
      <template #actions>
        <div class="flex items-center gap-1 rounded-lg border bg-card p-1">
          <Button
            variant="ghost"
            size="sm"
            :class="viewMode === 'calendar' && 'bg-accent'"
            @click="viewMode = 'calendar'"
          >
            <LayoutGrid class="size-4" />
            تقويم
          </Button>
          <Button variant="ghost" size="sm" :class="viewMode === 'list' && 'bg-accent'" @click="viewMode = 'list'">
            <List class="size-4" />
            قائمة
          </Button>
        </div>
        <Button v-if="canWrite" @click="openCreate()">
          <Plus class="size-4" />
          اجتماع جديد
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

    <div v-if="isPending" class="space-y-2">
      <Skeleton class="h-96 w-full" />
    </div>
    <EmptyState v-else-if="isError" title="تعذّر تحميل الاجتماعات" message="تحقق من الاتصال بالخادم ثم حاول مرة أخرى." :retry="() => queryClient.invalidateQueries()" />

    <div v-else-if="viewMode === 'calendar'" class="overflow-hidden rounded-lg border bg-card">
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
              v-for="meeting in meetingsByDate.get(cell.date) ?? []"
              :key="meeting.id"
              type="button"
              class="block w-full truncate rounded bg-primary/15 px-1.5 py-0.5 text-start text-[11px] font-medium text-primary hover:bg-primary/25 sm:text-xs"
              @click.stop="openMeeting(meeting)"
            >
              {{ meeting.formatted_start_time ?? '' }} {{ meeting.title }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="space-y-2">
      <EmptyState
        v-if="monthMeetings.length === 0"
        title="لا توجد اجتماعات في هذا الشهر"
        message="جرّب شهراً آخر."
      />
      <article
        v-for="meeting in monthMeetings"
        :key="meeting.id"
        class="cursor-pointer rounded-lg border bg-card p-4 text-start shadow-sm transition-colors hover:bg-accent/40"
        role="button"
        tabindex="0"
        @click="openMeeting(meeting)"
        @keydown.enter="openMeeting(meeting)"
      >
        <div class="flex flex-wrap items-start justify-between gap-2">
          <h3 class="min-w-0 flex-1 basis-48 break-words text-base font-semibold">{{ meeting.title }}</h3>
          <Badge variant="secondary" class="shrink-0">{{ formatDate(meeting.formatted_date ?? meeting.date) }}</Badge>
        </div>

        <div class="mt-3 grid grid-cols-2 gap-2.5 text-sm lg:grid-cols-3">
          <div class="min-w-0 rounded-md bg-muted/40 px-3 py-2">
            <p class="text-xs text-muted-foreground">الوقت</p>
            <p class="font-medium break-words">
              {{ meeting.formatted_start_time ?? '' }}<span v-if="meeting.formatted_end_time"> - {{ meeting.formatted_end_time }}</span>
            </p>
          </div>
          <div v-if="meeting.location" class="min-w-0 rounded-md bg-muted/40 px-3 py-2">
            <p class="text-xs text-muted-foreground">المكان</p>
            <p class="font-medium break-words">{{ meeting.location }}</p>
          </div>
          <div v-if="meeting.project_ids.length > 0" class="min-w-0 rounded-md bg-muted/40 px-3 py-2">
            <p class="text-xs text-muted-foreground">المشاريع</p>
            <div class="mt-1 flex flex-wrap gap-1.5">
              <Badge
                v-for="projectId in meeting.project_ids"
                :key="projectId"
                variant="outline"
                class="max-w-full whitespace-normal break-words text-start"
              >
                {{ projectNameById.get(projectId) ?? `#${projectId}` }}
              </Badge>
            </div>
          </div>
          <div v-if="meeting.attendees" class="min-w-0 rounded-md bg-muted/40 px-3 py-2">
            <p class="text-xs text-muted-foreground">الحاضرون</p>
            <p class="whitespace-pre-line break-words">{{ meeting.attendees }}</p>
          </div>
          <div v-if="meeting.agenda" class="min-w-0 rounded-md bg-muted/40 px-3 py-2">
            <p class="text-xs text-muted-foreground">جدول الأعمال</p>
            <p class="whitespace-pre-line break-words">{{ meeting.agenda }}</p>
          </div>
          <div v-if="meeting.notes" class="min-w-0 rounded-md bg-muted/40 px-3 py-2">
            <p class="text-xs text-muted-foreground">ملاحظات</p>
            <p class="whitespace-pre-line break-words">{{ meeting.notes }}</p>
          </div>
        </div>
      </article>
    </div>

    <Dialog
      v-model:open="dialogOpen"
      :title="dialogMode === 'create' ? 'اجتماع جديد' : dialogMode === 'edit' ? 'تعديل اجتماع' : 'تفاصيل الاجتماع'"
      content-class="max-w-2xl"
    >
      <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="saveMutation.mutate()">
        <div class="space-y-2 sm:col-span-2">
          <Label for="meeting-title">العنوان</Label>
          <Input id="meeting-title" v-model="form.title" :disabled="isReadonly" />
          <FieldError :message="errors.title?.[0]" />
        </div>
        <div class="space-y-2">
          <Label for="meeting-date">التاريخ</Label>
          <Input id="meeting-date" v-model="form.date" type="date" :disabled="isReadonly" />
          <FieldError :message="errors.date?.[0]" />
        </div>
        <div class="grid grid-cols-2 gap-2 sm:gap-3">
          <div class="min-w-0 space-y-2">
            <Label for="meeting-start">من</Label>
            <Input id="meeting-start" v-model="form.start_time" type="time" :disabled="isReadonly" />
            <FieldError :message="errors.start_time?.[0]" />
          </div>
          <div class="space-y-2">
            <Label for="meeting-end">إلى</Label>
            <Input id="meeting-end" v-model="form.end_time" type="time" :disabled="isReadonly" />
            <FieldError :message="errors.end_time?.[0]" />
          </div>
        </div>
        <div class="space-y-2 sm:col-span-2">
          <Label for="meeting-location">المكان</Label>
          <Input id="meeting-location" v-model="form.location" list="meeting-locations" :disabled="isReadonly" />
          <datalist id="meeting-locations">
            <option v-for="location in locations.data.value ?? []" :key="location" :value="location" />
          </datalist>
          <FieldError :message="errors.location?.[0]" />
        </div>
        <div class="space-y-2 sm:col-span-2">
          <Label>المشاريع المرتبطة</Label>
          <MultiSelect
            v-model="form.project_ids"
            :options="(projectOptions.data.value ?? []).map((o) => ({ id: o.id, label: o.name }))"
            :disabled="isReadonly"
            placeholder="اختر المشاريع…"
          />
          <FieldError :message="errors.project_ids?.[0]" />
        </div>
        <div class="space-y-2">
          <Label for="meeting-attendees">الحاضرون</Label>
          <Textarea id="meeting-attendees" v-model="form.attendees" :disabled="isReadonly" />
          <FieldError :message="errors.attendees?.[0]" />
        </div>
        <div class="space-y-2">
          <Label for="meeting-agenda">جدول الأعمال</Label>
          <Textarea id="meeting-agenda" v-model="form.agenda" :disabled="isReadonly" />
          <FieldError :message="errors.agenda?.[0]" />
        </div>
        <div class="space-y-2 sm:col-span-2">
          <Label for="meeting-notes">ملاحظات</Label>
          <Textarea id="meeting-notes" v-model="form.notes" :disabled="isReadonly" />
          <FieldError :message="errors.notes?.[0]" />
        </div>

        <div class="flex items-center gap-2 pt-2 sm:col-span-2">
          <Button
            v-if="editing && dialogMode === 'edit'"
            type="button"
            variant="destructive"
            @click="confirmDelete = true"
          >
            <Trash2 class="size-4" />
            حذف
          </Button>
          <span class="flex-1" />
          <Button type="button" variant="outline" @click="dialogOpen = false">
            {{ isReadonly ? 'إغلاق' : 'إلغاء' }}
          </Button>
          <Button v-if="!isReadonly" type="submit" :disabled="saveMutation.isPending.value">
            {{ editing ? 'حفظ التعديلات' : 'إنشاء الاجتماع' }}
          </Button>
        </div>
      </form>
    </Dialog>

    <ConfirmDialog
      :open="confirmDelete"
      title="حذف الاجتماع"
      message="سيتم حذف الاجتماع نهائياً. هل أنت متأكد؟"
      confirm-label="حذف"
      destructive
      :loading="deleteMutation.isPending.value"
      @update:open="confirmDelete = $event"
      @confirm="editing && deleteMutation.mutate(editing)"
    />
  </div>
</template>
