<script setup lang="ts">
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/vue-query'
import { ChevronDown, Copy, Eye, GripVertical, Link2, ListChecks, Paperclip, Pencil, Search, SlidersHorizontal, Trash2, Waypoints } from 'lucide-vue-next'
import InboxIcon from '@/components/common/InboxIcon.vue'
import OutboxIcon from '@/components/common/OutboxIcon.vue'
import { computed, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InfiniteScrollSentinel from '@/components/common/InfiniteScrollSentinel.vue'
import MultiSelect from '@/components/common/MultiSelect.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import Button from '@/components/ui/button/Button.vue'
import { buttonVariants } from '@/components/ui/button/buttonVariants'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import Card from '@/components/ui/card/Card.vue'
import Input from '@/components/ui/input/Input.vue'
import Select from '@/components/ui/select/Select.vue'
import Skeleton from '@/components/ui/skeleton/Skeleton.vue'
import Tooltip from '@/components/ui/tooltip/Tooltip.vue'
import { api, errorMessage } from '@/lib/api'
import { CORRESPONDENCE_TYPE_LABELS } from '@/lib/labels'
import { cn, debounce } from '@/lib/utils'
import { useProjectOptions, usePartyOptions, useTagOptions, useUserOptions } from '@/queries/options'
import { useAuthStore } from '@/stores/auth'
import CorrespondenceCardContent from './CorrespondenceCardContent.vue'
import CorrespondenceFormDialog from './CorrespondenceFormDialog.vue'
import AttachmentsDialog from './AttachmentsDialog.vue'
import CorrespondenceRelationsDialog from './CorrespondenceRelationsDialog.vue'
import StepsDialog from './StepsDialog.vue'
import type { CorrespondenceCardData, CorrespondenceChildRef, CorrespondenceItem, Paginated } from '@/types/api'

const auth = useAuthStore()
const queryClient = useQueryClient()
const projectOptions = useProjectOptions()
const partyOptions = usePartyOptions()
const tagOptions = useTagOptions()
const userOptions = useUserOptions()

const projectNameById = computed(() => {
  const map = new Map<number, string>()
  for (const option of projectOptions.data.value ?? []) map.set(option.id, option.name)
  return map
})

const followerNameById = computed(() => {
  const map = new Map<number, string>()
  for (const option of userOptions.data.value ?? []) map.set(option.id, option.name)
  return map
})

// Same scoping as the backend correspondence list: only offer projects the
// current user can see correspondences for (superAdmin sees all).
const availableProjects = computed(() => {
  const all = projectOptions.data.value ?? []
  if (auth.hasPermission('correspondences.viewAll')) return all
  const mine = new Set(auth.user?.project_ids ?? [])
  return all.filter((option) => mine.has(option.id))
})

const searchInput = ref('')
const filtersOpen = ref(false)

const expandedCardIds = ref<number[]>(
  (() => {
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem('correspondences-expanded-cards') ?? '[]')
      return Array.isArray(saved) ? saved.filter((id): id is number => typeof id === 'number') : []
    } catch {
      return []
    }
  })(),
)

watch(expandedCardIds, (ids) => {
  try {
    sessionStorage.setItem('correspondences-expanded-cards', JSON.stringify(ids))
  } catch {
    // Storage unavailable: expanded state just won't persist.
  }
})

function toggleCardExpansion(correspondenceId: number): void {
  expandedCardIds.value = expandedCardIds.value.includes(correspondenceId)
    ? expandedCardIds.value.filter((id) => id !== correspondenceId)
    : [...expandedCardIds.value, correspondenceId]
}

function cardData(correspondence: CorrespondenceItem): CorrespondenceCardData {
  return {
    title: correspondence.title,
    type: correspondence.type,
    partyName:
      correspondence.type === 'incoming'
        ? (correspondence.sender?.name ?? (correspondence.from_id ? `#${correspondence.from_id}` : null))
        : (correspondence.receiver?.name ?? (correspondence.to_id ? `#${correspondence.to_id}` : null)),
    partyId: correspondence.type === 'incoming' ? correspondence.from_id : correspondence.to_id,
    projectNames: correspondence.project_ids.map(
      (projectId) => projectNameById.value.get(projectId) ?? `#${projectId}`,
    ),
    refNo: correspondence.ref_no,
    refDate: correspondence.ref_date,
    partyRefNo: correspondence.party_ref_no,
    partyRefDate: correspondence.party_ref_date,
    followerNames: correspondence.follow_ids.map(
      (followerId) => followerNameById.value.get(followerId) ?? `#${followerId}`,
    ),
    alertable: correspondence.alertable,
    pendingSteps: correspondence.uncompleted_steps ?? [],
    stepsProgress: correspondence.steps_progress,
  }
}

function childCardData(child: CorrespondenceChildRef): CorrespondenceCardData {
  return {
    title: child.title,
    type: child.type,
    partyName:
      child.type === 'incoming'
        ? (child.sender?.name ?? (child.from_id ? `#${child.from_id}` : null))
        : (child.receiver?.name ?? (child.to_id ? `#${child.to_id}` : null)),
    partyId: child.type === 'incoming' ? child.from_id : child.to_id,
    projectNames: child.projects.map((project) => project.name),
    refNo: child.ref_no,
    refDate: child.ref_date,
    partyRefNo: child.party_ref_no,
    partyRefDate: child.party_ref_date,
    followerNames: child.followers.map((follower) => follower.name),
    alertable: child.alertable ?? false,
    pendingSteps: child.uncompleted_steps ?? [],
    stepsProgress: child.steps_progress,
  }
}

const filters = reactive({
  search: '',
  project_ids: [] as number[],
  party_ids: [] as number[],
  follower_ids: [] as number[],
  tag_ids: [] as number[],
  types: [] as string[],
  statuses: [] as string[],
  orderBy: 'created_at',
})

watch(
  searchInput,
  debounce(() => {
    filters.search = searchInput.value
  }, 400),
)

// Persist filters so returning from a correspondence details page keeps them.
const FILTERS_STORAGE_KEY = 'correspondences-filters'
try {
  const raw = sessionStorage.getItem(FILTERS_STORAGE_KEY)
  if (raw) {
    const saved = JSON.parse(raw) as { filters?: Partial<typeof filters>; searchInput?: string }
    if (saved.filters) Object.assign(filters, saved.filters)
    if (typeof saved.searchInput === 'string') searchInput.value = saved.searchInput
  }
} catch {
  // Corrupted saved state: fall through with defaults.
}

watch(
  [filters, searchInput],
  () => {
    try {
      sessionStorage.setItem(
        FILTERS_STORAGE_KEY,
        JSON.stringify({ filters: { ...filters }, searchInput: searchInput.value }),
      )
    } catch {
      // Storage unavailable: filtering still works for this visit.
    }
  },
  { deep: true },
)

const queryParams = computed(() => {
  const params: Record<string, unknown> = { per_page: 30, orderBy: filters.orderBy }
  if (filters.search) params.search = filters.search
  if (filters.project_ids.length) params.project_ids = filters.project_ids
  if (filters.party_ids.length) params.party_ids = filters.party_ids
  if (filters.follower_ids.length) params.follower_ids = filters.follower_ids
  if (filters.tag_ids.length) params.tag_ids = filters.tag_ids
  if (filters.types.length) params.types = filters.types
  if (filters.statuses.length) params.statuses = filters.statuses
  return params
})

const query = useInfiniteQuery({
  queryKey: computed(() => ['correspondences', queryParams.value]),
  queryFn: async ({ pageParam = 1 }) => {
    const { data } = await api.get<Paginated<CorrespondenceItem>>('/api/v1/correspondences', {
      params: { ...queryParams.value, page: pageParam },
    })
    return data
  },
  initialPageParam: 1,
  getNextPageParam: (lastPage) =>
    lastPage.meta.current_page < lastPage.meta.last_page ? lastPage.meta.current_page + 1 : undefined,
})

const correspondences = computed(() => query.data.value?.pages.flatMap((page) => page.data) ?? [])

const headerDescription = computed(() => {
  const base = 'المراسلات الواردة والصادرة ومتابعتها'
  const total = query.data.value?.pages[0]?.meta.total
  return total === undefined ? base : `${base} — عدد السجلات: ${total}`
})

const formOpen = ref(false)
const editingCorrespondence = ref<CorrespondenceItem | null>(null)
const createType = ref<'incoming' | 'outgoing'>('incoming')

const duplicateSource = ref<CorrespondenceItem | null>(null)

function duplicateDefaults(correspondence: CorrespondenceItem) {
  return {
    project_ids: correspondence.project_ids,
    title: correspondence.title,
    from_id: correspondence.from_id,
    to_id: correspondence.to_id,
    tag_ids: correspondence.tag_ids,
    content: correspondence.content,
    notes: correspondence.notes,
    follow_ids: correspondence.follow_ids,
    alert_after: correspondence.alert_after,
  }
}

function openCreate(type: 'incoming' | 'outgoing' = 'incoming'): void {
  editingCorrespondence.value = null
  duplicateSource.value = null
  createType.value = type
  formOpen.value = true
}

function openDuplicate(correspondence: CorrespondenceItem): void {
  editingCorrespondence.value = null
  duplicateSource.value = correspondence
  createType.value = correspondence.type
  formOpen.value = true
}

function openEdit(correspondence: CorrespondenceItem): void {
  editingCorrespondence.value = correspondence
  formOpen.value = true
}

const linkedCreateOpen = ref(false)
const linkedSource = ref<CorrespondenceItem | null>(null)

const linkedCreateType = ref<'incoming' | 'outgoing'>('incoming')

function linkedDefaults(
  correspondence: CorrespondenceItem,
  type: 'incoming' | 'outgoing',
) {
  const activePartyId = auth.user?.party_id
  const involvesActive =
    activePartyId != null && (correspondence.from_id === activePartyId || correspondence.to_id === activePartyId)
  const counterpartyId = involvesActive
    ? correspondence.from_id === activePartyId
      ? correspondence.to_id
      : correspondence.from_id
    : null

  return {
    project_ids: correspondence.project_ids,
    title: correspondence.title,
    from_id: type === 'incoming' ? (counterpartyId ?? correspondence.to_id) : correspondence.from_id,
    to_id: type === 'outgoing' ? (counterpartyId ?? correspondence.from_id) : correspondence.to_id,
    tag_ids: correspondence.tag_ids,
  }
}

function openQuickLinkedCreate(correspondence: CorrespondenceItem, type: 'incoming' | 'outgoing'): void {
  linkedSource.value = correspondence
  linkedCreateType.value = type
  linkedCreateOpen.value = true
}

const stepsOpen = ref(false)
const stepsCorrespondence = ref<CorrespondenceItem | null>(null)

function openStepsManager(correspondence: CorrespondenceItem): void {
  stepsCorrespondence.value = correspondence
  stepsOpen.value = true
}

const attachmentsOpen = ref(false)
const attachmentsCorrespondence = ref<CorrespondenceItem | null>(null)

function openAttachmentsManager(correspondence: CorrespondenceItem): void {
  attachmentsCorrespondence.value = correspondence
  attachmentsOpen.value = true
}

const relationsOpen = ref(false)
const relationsCorrespondence = ref<CorrespondenceItem | null>(null)

function openRelationsManager(correspondence: CorrespondenceItem): void {
  relationsCorrespondence.value = correspondence
  relationsOpen.value = true
}

const deleting = ref<CorrespondenceItem | null>(null)
const deleteMutation = useMutation({
  mutationFn: async (correspondence: CorrespondenceItem) => {
    await api.delete(`/api/v1/correspondences/${correspondence.id}`)
  },
  onSuccess: () => {
    toast.success('تم حذف المراسلة')
    deleting.value = null
    void queryClient.invalidateQueries({ queryKey: ['correspondences'] })
  },
  onError: (error) => toast.error(errorMessage(error)),
})

// Drag & drop: drag a card by its grip handle onto another card to add
// that card as an additional parent. The row is only draggable while the
// handle is pressed, so card text stays selectable.
const draggedCorrespondenceId = ref<number | null>(null)
const dragHandleCorrespondenceId = ref<number | null>(null)
const dropTargetCorrespondenceId = ref<number | null>(null)

const attachParentMutation = useMutation({
  mutationFn: async ({ correspondenceId, parentId }: { correspondenceId: number; parentId: number }) => {
    await api.post(`/api/v1/correspondences/${correspondenceId}/parents`, { parent_id: parentId })
  },
  onSuccess: () => {
    toast.success('تم تعيين المراسلة كابنة للمراسلة الأب')
    void queryClient.invalidateQueries({ queryKey: ['correspondences'] })
  },
  onError: (error) => toast.error(errorMessage(error)),
})

function onCorrespondenceDragStart(correspondence: CorrespondenceItem, event: DragEvent): void {
  // Let clicks/drags on buttons and links (actions, expand, details) behave normally.
  if ((event.target as Element | null)?.closest('button, a, input, textarea, select')) {
    event.preventDefault()
    return
  }

  draggedCorrespondenceId.value = correspondence.id
  dropTargetCorrespondenceId.value = null

  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(correspondence.id))
  }
}

function clearCorrespondenceDrag(): void {
  draggedCorrespondenceId.value = null
  dragHandleCorrespondenceId.value = null
  dropTargetCorrespondenceId.value = null
}

function isDescendantOf(correspondence: CorrespondenceItem, ancestorId: number): boolean {
  return correspondence.ancestor_ids?.includes(ancestorId) ?? false
}

function onCorrespondenceDragOver(correspondence: CorrespondenceItem, event: DragEvent): void {
  const sourceId = draggedCorrespondenceId.value

  if (sourceId === null || sourceId === correspondence.id || isDescendantOf(correspondence, sourceId)) {
    dropTargetCorrespondenceId.value = null
    return
  }

  event.preventDefault()

  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'move'
  }

  dropTargetCorrespondenceId.value = correspondence.id
}

function onCorrespondenceDragLeave(correspondence: CorrespondenceItem): void {
  if (dropTargetCorrespondenceId.value === correspondence.id) {
    dropTargetCorrespondenceId.value = null
  }
}

function onCorrespondenceDrop(correspondence: CorrespondenceItem, event: DragEvent): void {
  event.preventDefault()

  const sourceId =
    draggedCorrespondenceId.value ?? Number(event.dataTransfer?.getData('text/plain') || 0)
  dropTargetCorrespondenceId.value = null

  if (!sourceId || sourceId === correspondence.id) return

  const source = correspondences.value.find((item) => item.id === sourceId)

  if (!source?.can_update) return

  if (isDescendantOf(correspondence, sourceId)) {
    toast.error('لا يمكن تعيين أحد الأحفاد أباً لهذه المراسلة.')
    return
  }

  if (source.parent_ids.includes(correspondence.id)) {
    toast.info('هذه المراسلة ابنٌ لهذه المراسلة بالفعل')
    return
  }

  attachParentMutation.mutate({ correspondenceId: sourceId, parentId: correspondence.id })
}

function filterByParty(partyId: number): void {
  if (!filters.party_ids.includes(partyId)) {
    filters.party_ids = [...filters.party_ids, partyId]
  }
}

function clearFilters(): void {
  searchInput.value = ''
  filters.search = ''
  filters.project_ids = []
  filters.party_ids = []
  filters.follower_ids = []
  filters.tag_ids = []
  filters.types = []
  filters.statuses = []
  filters.orderBy = 'created_at'
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="المراسلات" :description="headerDescription">
      <template #actions>
        <template v-if="auth.hasPermission('correspondences.create')">
          <Button @click="openCreate('incoming')">
            <InboxIcon class="size-4" />
            وارد جديد
          </Button>
          <Button variant="outline" @click="openCreate('outgoing')">
            <OutboxIcon class="size-4" />
            صادر جديد
          </Button>
        </template>
      </template>
    </PageHeader>

    <Card>
      <Button
        variant="outline"
        size="sm"
        :class="cn('w-full justify-between md:hidden', filtersOpen && 'mb-3')"
        :aria-expanded="filtersOpen"
        aria-controls="correspondence-filters"
        @click="filtersOpen = !filtersOpen"
      >
        <span class="flex items-center gap-2">
          <SlidersHorizontal class="size-4" />
          الفلاتر
        </span>
        <ChevronDown class="size-4 transition-transform duration-300" :class="filtersOpen && 'rotate-180'" />
      </Button>
      <div
        :class="
          cn(
            'grid transition-[grid-template-rows,opacity] duration-300 ease-in-out md:grid-rows-[1fr] md:opacity-100',
            filtersOpen
              ? 'grid-rows-[1fr] opacity-100'
              : 'pointer-events-none grid-rows-[0fr] opacity-0 md:pointer-events-auto',
          )
        "
      >
      <div
        id="correspondence-filters"
        class="grid min-h-0 items-start gap-3 overflow-hidden p-1 md:grid-cols-2 xl:grid-cols-4"
      >
        <div class="relative md:col-span-2 xl:col-span-1">
          <Search class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input v-model="searchInput" placeholder="بحث بالموضوع أو المحتوى أو الإشارة…" class="ps-9" />
        </div>
        <MultiSelect
          v-model="filters.project_ids"
          :options="availableProjects.map((o) => ({ id: o.id, label: o.name }))"
          placeholder="المشروع"
        />
        <MultiSelect
          v-model="filters.party_ids"
          :options="(partyOptions.data.value ?? []).filter((o) => o.id !== auth.user?.party_id).map((o) => ({ id: o.id, label: o.name }))"
          placeholder="الجهة"
        />
        <MultiSelect
          v-model="filters.follower_ids"
          :options="(userOptions.data.value ?? []).map((o) => ({ id: o.id, label: o.name }))"
          placeholder="مسؤولي المتابعة"
        />
        <MultiSelect
          v-model="filters.tag_ids"
          :options="(tagOptions.data.value ?? []).map((o) => ({ id: o.id, label: o.name }))"
          placeholder="التصنيف"
        />
        <MultiSelect
          v-model="filters.types"
          :options="Object.entries(CORRESPONDENCE_TYPE_LABELS).map(([value, label]) => ({ id: value, label }))"
          placeholder="النوع"
        />
        <MultiSelect
          v-model="filters.statuses"
          :options="[
            { id: 'pending', label: 'قيد المتابعة' },
            { id: 'completed', label: 'مكتمل' },
          ]"
          placeholder="الحالة"
        />
        <div class="flex flex-wrap items-center gap-2">
          <Select
            v-model="filters.orderBy"
            :options="[
              { value: 'created_at', label: 'الأحدث إنشاءً' },
              { value: 'updated_at', label: 'الأحدث تحديثاً' },
            ]"
            class="min-w-0 flex-1"
          />
          <Button variant="ghost" size="sm" @click="clearFilters">مسح الكل</Button>
        </div>
      </div>
      </div>
    </Card>

    <div v-if="query.isPending.value" class="grid gap-4">
      <Skeleton v-for="i in 3" :key="i" class="h-96 w-full justify-self-start sm:w-2/3" />
    </div>

    <EmptyState
      v-else-if="query.isError.value"
      title="تعذّر تحميل المراسلات"
      message="تحقق من الاتصال بالخادم ثم حاول مرة أخرى."
      :retry="() => queryClient.invalidateQueries()"
    />
    <EmptyState
      v-else-if="correspondences.length === 0"
      title="لا توجد مراسلات"
      message="جرّب تعديل عوامل التصفية أو أنشئ مراسلةً جديدةً."
    />

    <div v-else class="grid gap-4">
      <div
        v-for="correspondence in correspondences"
        :key="correspondence.id"
        :draggable="correspondence.can_update && dragHandleCorrespondenceId === correspondence.id"
        :class="[
          correspondence.type === 'outgoing'
            ? 'flex w-full flex-wrap items-center gap-2'
            : 'flex w-full flex-row-reverse flex-wrap items-center gap-2',
          draggedCorrespondenceId === correspondence.id && 'opacity-60',
        ]"
        @dragstart="onCorrespondenceDragStart(correspondence, $event)"
        @dragend="clearCorrespondenceDrag"
        @dragover="onCorrespondenceDragOver(correspondence, $event)"
        @dragleave="onCorrespondenceDragLeave(correspondence)"
        @drop="onCorrespondenceDrop(correspondence, $event)"
      >
        <Card
          :class="
            (correspondence.type === 'outgoing'
              ? 'w-full flex-none border-2 border-emerald-500 transition-shadow hover:shadow-md sm:w-2/3'
              : 'w-full flex-none border-2 border-primary transition-shadow hover:shadow-md sm:w-2/3') +
            (dropTargetCorrespondenceId === correspondence.id ? ' shadow-lg ring-4 ring-primary/40' : '')
          "
        >
        <CorrespondenceCardContent :data="cardData(correspondence)" :expanded="expandedCardIds.includes(correspondence.id)" show-party-filter @toggle="toggleCardExpansion(correspondence.id)" @party-filter="filterByParty" />
        </Card>

        <div class="flex max-w-full flex-wrap items-center gap-1.5" @click.stop>
              <Tooltip v-if="correspondence.can_update" text="اسحب إلى المراسلة الأب">
                <span
                  class="inline-flex touch-none cursor-grab items-center justify-center px-1 text-muted-foreground select-none active:cursor-grabbing"
                  aria-label="اسحب لتعيين مراسلة أب"
                  @pointerdown="dragHandleCorrespondenceId = correspondence.id"
                  @pointerup="dragHandleCorrespondenceId = null"
                >
                  <GripVertical class="size-4" />
                </span>
              </Tooltip>
              <Tooltip v-if="auth.hasPermission('correspondences.create')" text="وارد مرتبط">
                <Button variant="outline" size="icon" aria-label="وارد مرتبط" @click="openQuickLinkedCreate(correspondence, 'incoming')">
                  <InboxIcon class="size-4" />
                </Button>
              </Tooltip>
              <Tooltip v-if="auth.hasPermission('correspondences.create')" text="صادر مرتبط">
                <Button variant="outline" size="icon" aria-label="صادر مرتبط" @click="openQuickLinkedCreate(correspondence, 'outgoing')">
                  <OutboxIcon class="size-4" />
                </Button>
              </Tooltip>
              <Tooltip v-if="auth.hasPermission('correspondences.steps.view')" text="الإجراءات">
                <Button variant="outline" size="icon" aria-label="الإجراءات" @click="openStepsManager(correspondence)">
                  <ListChecks class="size-4" />
                </Button>
              </Tooltip>
              <Tooltip v-if="auth.hasPermission('correspondences.attachments.view')" text="المرفقات">
                <Button variant="outline" class="gap-1 px-2" aria-label="المرفقات" @click="openAttachmentsManager(correspondence)">
                  <Paperclip class="size-4" />
                  <span v-if="(correspondence.attachments_count ?? 0) > 0" class="text-xs">{{ correspondence.attachments_count }}</span>
                </Button>
              </Tooltip>
              <PopoverRoot v-if="(correspondence.children_count ?? 0) > 0">
                <PopoverTrigger as-child>
                  <button
                    type="button"
                    :class="buttonVariants({ variant: 'outline', size: 'icon' })"
                    :title="`الأبناء (${correspondence.children_count ?? 0})`"
                    aria-label="عرض المراسلات الأبناء"
                  >
                    <Link2 class="size-4" />
                  </button>
                </PopoverTrigger>
                <PopoverPortal>
                  <PopoverContent
                    align="start"
                    :side-offset="4"
                    class="z-50 max-h-[70vh] w-[min(36rem,calc(100vw-2rem))] overflow-y-auto rounded-md border bg-popover p-2 text-popover-foreground shadow-md"
                  >
                    <div class="flex flex-col gap-2">
                      <Card
                        v-for="child in correspondence.children ?? []"
                        :key="child.id"
                        :class="
                          child.type === 'outgoing'
                            ? 'border-2 border-emerald-500'
                            : 'border-2 border-primary'
                        "
                      >
                        <CorrespondenceCardContent :data="childCardData(child)" />
                      </Card>
                    </div>
                  </PopoverContent>
                </PopoverPortal>
              </PopoverRoot>
              <Tooltip text="التفاصيل">
                <RouterLink
                  :to="{ name: 'correspondence-details', params: { id: correspondence.id } }"
                  target="_blank"
                  rel="noopener"
                  :class="buttonVariants({ variant: 'outline', size: 'icon' })"
                  aria-label="التفاصيل"
                >
                  <Eye class="size-4" />
                </RouterLink>
              </Tooltip>
              <Tooltip v-if="correspondence.can_update" text="العلاقات">
                <Button variant="outline" size="icon" aria-label="العلاقات" @click="openRelationsManager(correspondence)">
                  <Waypoints class="size-4" />
                </Button>
              </Tooltip>
              <Tooltip v-if="auth.hasPermission('correspondences.duplicate')" text="نسخ المراسلة">
                <Button variant="outline" size="icon" aria-label="نسخ المراسلة" @click="openDuplicate(correspondence)">
                  <Copy class="size-4" />
                </Button>
              </Tooltip>
              <Tooltip v-if="correspondence.can_update" text="تعديل المراسلة">
                <Button variant="outline" size="icon" aria-label="تعديل المراسلة" @click="openEdit(correspondence)">
                  <Pencil class="size-4" />
                </Button>
              </Tooltip>
              <Tooltip v-if="correspondence.can_delete" text="حذف المراسلة">
                <Button variant="outline" size="icon" aria-label="حذف المراسلة" @click="deleting = correspondence">
                  <Trash2 class="size-4 text-destructive" />
                </Button>
              </Tooltip>
        </div>
      </div>
    </div>

    <InfiniteScrollSentinel
      :has-next-page="query.hasNextPage.value"
      :is-fetching-next-page="query.isFetchingNextPage.value"
      :item-count="correspondences.length"
      finished-label="تم تحميل جميع المراسلات"
      @load-more="query.fetchNextPage()"
    />

    <CorrespondenceFormDialog
      v-model:open="formOpen"
      :correspondence="editingCorrespondence"
      :initial-type="createType"
      :initial-create-defaults="duplicateSource ? duplicateDefaults(duplicateSource) : undefined"
    />

    <StepsDialog v-model:open="stepsOpen" :correspondence="stepsCorrespondence" />

    <AttachmentsDialog v-model:open="attachmentsOpen" :correspondence="attachmentsCorrespondence" />

    <CorrespondenceRelationsDialog v-model:open="relationsOpen" :correspondence-id="relationsCorrespondence?.id ?? null" />

    <CorrespondenceFormDialog
      v-if="linkedSource"
      v-model:open="linkedCreateOpen"
      :correspondence="null"
      :initial-type="linkedCreateType"
      :initial-parents="[{ id: linkedSource.id, title: linkedSource.title }]"
      :initial-create-defaults="linkedDefaults(linkedSource, linkedCreateType)"
    />

    <ConfirmDialog
      :open="deleting !== null"
      title="حذف المراسلة"
      message="سيتم حذف المراسلة وكل إجراءاته ومرفقاته نهائياً. هل أنت متأكد؟"
      confirm-label="حذف"
      destructive
      :loading="deleteMutation.isPending.value"
      @update:open="(value) => { if (!value) deleting = null }"
      @confirm="deleting && deleteMutation.mutate(deleting)"
    />
  </div>
</template>
