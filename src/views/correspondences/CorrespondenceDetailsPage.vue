<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { AlertTriangle, AlignLeft, Building2, Copy, Eye, Hash, ListChecks, Pencil, Trash2, Waypoints } from 'lucide-vue-next'
import InboxIcon from '@/components/common/InboxIcon.vue'
import OutboxIcon from '@/components/common/OutboxIcon.vue'
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Badge from '@/components/ui/badge/Badge.vue'
import Button from '@/components/ui/button/Button.vue'
import { buttonVariants } from '@/components/ui/button/buttonVariants'
import Card from '@/components/ui/card/Card.vue'
import Skeleton from '@/components/ui/skeleton/Skeleton.vue'
import Tooltip from '@/components/ui/tooltip/Tooltip.vue'
import { api, errorMessage } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import { formatDate } from '@/lib/utils'
import { useProjectOptions, useTagOptions, useUserOptions } from '@/queries/options'
import AttachmentsSection from './AttachmentsSection.vue'
import CorrespondenceCardContent from './CorrespondenceCardContent.vue'
import CorrespondenceFormDialog from './CorrespondenceFormDialog.vue'
import CorrespondenceRelationsDialog from './CorrespondenceRelationsDialog.vue'
import StepsSection from './StepsSection.vue'
import type { CorrespondenceCardData, CorrespondenceItem, CorrespondenceSummaryRef, Single } from '@/types/api'

const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()
const auth = useAuthStore()

const correspondenceId = computed(() => Number(route.params.id))

const { data: correspondence, isPending, isError } = useQuery({
  queryKey: computed(() => ['correspondence', correspondenceId.value]),
  queryFn: async () => {
    const { data } = await api.get<Single<CorrespondenceItem>>(`/api/v1/correspondences/${correspondenceId.value}`)
    return data.data
  },
  enabled: computed(() => Number.isFinite(correspondenceId.value) && correspondenceId.value > 0),
})

const projectOptions = useProjectOptions()
const tagOptions = useTagOptions()
const userOptions = useUserOptions()

function namesByIds(ids: number[], options: { id: number; name: string }[]): string {
  return ids.map((id) => options.find((option) => option.id === id)?.name ?? `#${id}`).join('، ')
}

function relatedCardData(related: CorrespondenceSummaryRef): CorrespondenceCardData {
  return {
    title: related.title,
    type: related.type,
    partyName:
      related.type === 'incoming'
        ? (related.sender?.name ?? (related.from_id ? `#${related.from_id}` : null))
        : (related.receiver?.name ?? (related.to_id ? `#${related.to_id}` : null)),
    partyId: related.type === 'incoming' ? (related.from_id ?? null) : (related.to_id ?? null),
    projectNames: (related.projects ?? []).map((project) => project.name),
    refNo: related.ref_no,
    refDate: related.ref_date,
    partyRefNo: related.party_ref_no ?? null,
    partyRefDate: related.party_ref_date ?? null,
    followerNames: (related.followers ?? []).map((follower) => follower.name),
    alertable: related.alertable ?? false,
    pendingSteps: related.uncompleted_steps ?? [],
    stepsProgress: related.steps_progress,
  }
}

function goBack(): void {
  void router.push({ name: 'correspondences' })
}

const editOpen = ref(false)
const relationsOpen = ref(false)
const duplicateOpen = ref(false)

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

function onCorrespondenceSaved(): void {
  void queryClient.invalidateQueries({ queryKey: ['correspondence', correspondenceId.value] })
}

const createLinkedOpen = ref(false)
const createLinkedType = ref<'incoming' | 'outgoing'>('incoming')

const confirmDelete = ref(false)
const deleteMutation = useMutation({
  mutationFn: async () => {
    await api.delete(`/api/v1/correspondences/${correspondenceId.value}`)
  },
  onSuccess: () => {
    toast.success('تم حذف المراسلة')
    confirmDelete.value = false
    void queryClient.invalidateQueries({ queryKey: ['correspondences'] })
    void router.push({ name: 'correspondences' })
  },
  onError: (error) => toast.error(errorMessage(error)),
})
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center gap-x-2 gap-y-3">
      <div class="flex min-w-0 flex-1 basis-full items-center gap-1 sm:basis-0">
        <h2 class="min-w-0 flex-1 break-words whitespace-pre-line text-lg font-bold sm:text-xl">
          {{ correspondence?.title ?? 'تفاصيل المراسلة' }}
        </h2>
      </div>
      <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        <Button v-if="correspondence?.can_update" variant="outline" size="sm" class="flex-1 sm:flex-none" @click="relationsOpen = true">
          <Waypoints class="size-4" />
          العلاقات
        </Button>
        <Button v-if="auth.hasPermission('correspondences.duplicate')" variant="outline" size="sm" class="flex-1 sm:flex-none" @click="duplicateOpen = true">
          <Copy class="size-4" />
          نسخ
        </Button>
        <Button v-if="correspondence?.can_update" variant="outline" size="sm" class="flex-1 sm:flex-none" @click="editOpen = true">
          <Pencil class="size-4" />
          تعديل
        </Button>
        <Button v-if="correspondence?.can_delete" variant="destructive" size="sm" class="flex-1 sm:flex-none" @click="confirmDelete = true">
          <Trash2 class="size-4" />
          حذف
        </Button>
      </div>
    </div>

    <div v-if="isPending" class="space-y-2">
      <Skeleton class="h-6 w-1/3" />
      <Skeleton class="h-32 w-full" />
      <Skeleton class="h-48 w-full" />
    </div>

    <EmptyState
      v-else-if="isError || !correspondence"
      title="تعذّر تحميل المراسلة"
      message="قد يكون المراسلة محذوفاً أو لا تملك صلاحية الوصول إليه."
    >
      <Button variant="outline" size="sm" @click="goBack">عودة للقائمة</Button>
    </EmptyState>

    <template v-else>
      <div class="rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <div class="flex flex-wrap items-center gap-2">
          <Badge :variant="correspondence.type === 'incoming' ? 'default' : 'success'">
            {{ correspondence.type === 'incoming' ? 'وارد' : 'صادر' }}
          </Badge>
          <Badge v-if="correspondence.alertable" variant="destructive" class="animate-pulse">
            <AlertTriangle class="size-3" />
            تنبيه متابعة
          </Badge>
        </div>

        <div class="mt-4 grid gap-6 lg:grid-cols-2">
          <section class="space-y-2.5">
            <h4 class="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Building2 class="size-4" />
              الأطراف والمشاريع
            </h4>
            <dl class="grid gap-3 text-sm break-words sm:grid-cols-2">
              <div class="min-w-0">
                <dt class="text-muted-foreground">{{ correspondence.type === 'incoming' ? 'من جهة' : 'إلى جهة' }}</dt>
                <dd class="font-medium">
                  {{
                    correspondence.type === 'incoming'
                      ? (correspondence.sender?.name ?? '—')
                      : (correspondence.receiver?.name ?? '—')
                  }}
                </dd>
              </div>
              <div>
                <dt class="text-muted-foreground">المشاريع</dt>
                <dd class="font-medium">
                  {{
                    correspondence.project_ids.length
                      ? namesByIds(correspondence.project_ids, projectOptions.data.value ?? [])
                      : '—'
                  }}
                </dd>
              </div>
              <div v-if="correspondence.tag_ids.length > 0">
                <dt class="text-muted-foreground">التصنيفات</dt>
                <dd class="font-medium">{{ namesByIds(correspondence.tag_ids, tagOptions.data.value ?? []) }}</dd>
              </div>
              <div v-if="correspondence.follow_ids.length > 0">
                <dt class="text-muted-foreground">مسؤولي المتابعة</dt>
                <dd class="font-medium">{{ namesByIds(correspondence.follow_ids, userOptions.data.value ?? []) }}</dd>
              </div>
              <div v-if="correspondence.creator">
                <dt class="text-muted-foreground">المنشئ</dt>
                <dd class="font-medium">{{ correspondence.creator.name }}</dd>
              </div>
            </dl>
          </section>

          <section class="space-y-2.5">
            <h4 class="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Hash class="size-4" />
              الإشارات والتواريخ
            </h4>
            <dl class="grid gap-3 text-sm break-words sm:grid-cols-2">
              <div v-if="correspondence.ref_no" class="min-w-0">
                <dt class="text-muted-foreground">الإشارة</dt>
                <dd dir="ltr" class="break-words text-end font-medium">{{ correspondence.ref_no }}</dd>
              </div>
              <div>
                <dt class="text-muted-foreground">تاريخ الإشارة</dt>
                <dd class="font-medium">{{ formatDate(correspondence.ref_date) }}</dd>
              </div>
              <div v-if="correspondence.party_ref_no">
                <dt class="text-muted-foreground">إشارة الجهة</dt>
                <dd class="font-medium">{{ correspondence.party_ref_no }}</dd>
              </div>
              <div v-if="correspondence.party_ref_date">
                <dt class="text-muted-foreground">تاريخ إشارة الجهة</dt>
                <dd class="font-medium">{{ formatDate(correspondence.party_ref_date) }}</dd>
              </div>
              <div v-if="correspondence.created_at">
                <dt class="text-muted-foreground">تاريخ الإنشاء</dt>
                <dd class="font-medium">{{ formatDate(correspondence.created_at) }}</dd>
              </div>
              <div v-if="correspondence.updated_at">
                <dt class="text-muted-foreground">آخر تحديث</dt>
                <dd class="font-medium">{{ formatDate(correspondence.updated_at) }}</dd>
              </div>
            </dl>
          </section>

          <section
            v-if="correspondence.alert_after > 0 || (correspondence.steps_progress && correspondence.steps_progress.total > 0) || (correspondence.parents?.length ?? 0) > 0 || (correspondence.children_count ?? 0) > 0"
            class="space-y-2.5"
          >
            <h4 class="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <ListChecks class="size-4" />
              المتابعة والتسلسل
            </h4>
            <dl class="grid gap-3 text-sm break-words sm:grid-cols-2">
              <div v-if="correspondence.alert_after > 0" class="min-w-0">
                <dt class="text-muted-foreground">التنبيه بعد</dt>
                <dd class="font-medium">{{ correspondence.alert_after }} يوم</dd>
              </div>
              <div v-if="correspondence.steps_progress && correspondence.steps_progress.total > 0">
                <dt class="text-muted-foreground">الإجراءات</dt>
                <dd class="font-medium">
                  منجز {{ correspondence.steps_progress.completed }} · متبقية
                  {{ correspondence.steps_progress.pending }} من {{ correspondence.steps_progress.total }}
                </dd>
              </div>
              <div v-if="(correspondence.parents?.length ?? 0) > 0">
                <dt class="text-muted-foreground">المراسلات الآباء</dt>
                <dd class="font-medium">{{ correspondence.parents?.length }}</dd>
              </div>
              <div v-if="(correspondence.children_count ?? 0) > 0">
                <dt class="text-muted-foreground">الأبناء</dt>
                <dd class="font-medium">{{ correspondence.children_count }}</dd>
              </div>
            </dl>
          </section>

          <section v-if="correspondence.content || correspondence.notes" class="space-y-2.5 lg:col-span-2">
            <h4 class="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <AlignLeft class="size-4" />
              المحتوى والملاحظات
            </h4>
            <dl class="space-y-3 text-sm break-words">
              <div v-if="correspondence.content">
                <dt class="text-muted-foreground">المحتوى</dt>
                <dd class="whitespace-pre-line font-medium">{{ correspondence.content }}</dd>
              </div>
              <div v-if="correspondence.notes">
                <dt class="text-muted-foreground">ملاحظات</dt>
                <dd class="whitespace-pre-line font-medium">{{ correspondence.notes }}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      <div
        v-if="(correspondence.parents?.length ?? 0) > 0 || (correspondence.children_count ?? 0) > 0 || correspondence.can_update"
        class="rounded-xl border bg-card p-4 shadow-sm sm:p-6"
      >
        <div class="space-y-4">
          <div v-if="(correspondence.parents?.length ?? 0) > 0" class="space-y-2">
            <h3 class="font-semibold">المراسلات الآباء ({{ correspondence.parents?.length ?? 0 }})</h3>
            <div v-for="parent in correspondence.parents" :key="parent.id" class="flex flex-col gap-2 sm:flex-row sm:items-start">
              <Card
                class="min-w-0 flex-1"
                :class="parent.type === 'outgoing' ? 'border-2 border-emerald-500' : 'border-2 border-primary'"
              >
                <CorrespondenceCardContent :data="relatedCardData(parent)" />
              </Card>
              <Tooltip text="التفاصيل">
                <RouterLink
                  :to="{ name: 'correspondence-details', params: { id: parent.id } }"
                  target="_blank"
                  rel="noopener"
                  :class="buttonVariants({ variant: 'outline', size: 'icon' })"
                  class="self-end sm:self-start"
                  aria-label="التفاصيل"
                >
                  <Eye class="size-4" />
                </RouterLink>
              </Tooltip>
            </div>
          </div>

          <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="flex-1 font-semibold">المراسلات الأبناء ({{ correspondence.children_count ?? 0 }})</h3>
            <Button
              v-if="correspondence.can_update"
              variant="outline"
              size="sm"
              @click="createLinkedType = 'incoming'; createLinkedOpen = true"
            >
              <InboxIcon class="size-4" />
              وارد جديد مرتبط
            </Button>
            <Button
              v-if="correspondence.can_update"
              variant="outline"
              size="sm"
              @click="createLinkedType = 'outgoing'; createLinkedOpen = true"
            >
              <OutboxIcon class="size-4" />
              صادر جديد مرتبط
            </Button>
          </div>

          <p
            v-if="(correspondence.children_count ?? 0) === 0"
            class="text-sm text-muted-foreground"
          >
            لا توجد مراسلات ابنة بعد — أنشئ مراسلةً ابنةً لهذه المراسلة.
          </p>

          <div v-if="(correspondence.children_count ?? 0) > 0" class="space-y-3">
            <div v-for="child in correspondence.children" :key="child.id" class="flex flex-col gap-2 sm:flex-row sm:items-start">
              <Card
                class="min-w-0 flex-1"
                :class="child.type === 'outgoing' ? 'border-2 border-emerald-500' : 'border-2 border-primary'"
              >
                <CorrespondenceCardContent :data="relatedCardData(child)" />
              </Card>
              <Tooltip text="التفاصيل">
                <RouterLink
                  :to="{ name: 'correspondence-details', params: { id: child.id } }"
                  target="_blank"
                  rel="noopener"
                  :class="buttonVariants({ variant: 'outline', size: 'icon' })"
                  class="self-end sm:self-start"
                  aria-label="التفاصيل"
                >
                  <Eye class="size-4" />
                </RouterLink>
              </Tooltip>
            </div>
          </div>
          </div>
        </div>
      </div>

      <div class="rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <StepsSection :key="correspondence.id" :correspondence-id="correspondence.id" :can-manage="correspondence.can_update" />
      </div>

      <div class="rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <AttachmentsSection :key="`att-${correspondence.id}`" :correspondence-id="correspondence.id" :can-manage="correspondence.can_update" />
      </div>
    </template>

    <CorrespondenceFormDialog v-model:open="editOpen" :correspondence="correspondence ?? null" @saved="onCorrespondenceSaved" />

    <CorrespondenceRelationsDialog v-model:open="relationsOpen" :correspondence-id="correspondenceId" />

    <CorrespondenceFormDialog
      v-if="correspondence"
      v-model:open="duplicateOpen"
      :correspondence="null"
      :initial-type="correspondence.type"
      :initial-create-defaults="duplicateDefaults(correspondence)"
    />

    <CorrespondenceFormDialog
      v-if="correspondence"
      v-model:open="createLinkedOpen"
      :correspondence="null"
      :initial-type="createLinkedType"
      :initial-parents="[{ id: correspondence.id, title: correspondence.title }]"
      :initial-create-defaults="linkedDefaults(correspondence, createLinkedType)"
      @saved="onCorrespondenceSaved"
    />

    <ConfirmDialog
      :open="confirmDelete"
      title="حذف المراسلة"
      message="سيتم حذف المراسلة وكل إجراءاته ومرفقاته نهائياً. هل أنت متأكد؟"
      confirm-label="حذف"
      destructive
      :loading="deleteMutation.isPending.value"
      @update:open="confirmDelete = $event"
      @confirm="deleteMutation.mutate()"
    />
  </div>
</template>
