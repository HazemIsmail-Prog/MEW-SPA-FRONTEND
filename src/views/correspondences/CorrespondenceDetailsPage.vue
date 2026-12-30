<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { AlertTriangle, AlignLeft, Building2, Copy, Hash, ListChecks, Loader2, Trash2, Waypoints } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Badge from '@/components/ui/badge/Badge.vue'
import Button from '@/components/ui/button/Button.vue'
import Card from '@/components/ui/card/Card.vue'
import { api, errorMessage } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import { formatDate } from '@/lib/utils'
import { useProjectOptions, useTagOptions, useUserOptions } from '@/queries/options'
import AttachmentsSection from './AttachmentsSection.vue'
import CorrespondenceCardContent from './CorrespondenceCardContent.vue'
import CorrespondenceForm from './CorrespondenceForm.vue'
import CorrespondenceRelationsDialog from './CorrespondenceRelationsDialog.vue'
import StepsSection from './StepsSection.vue'
import type { CorrespondenceCardData, CorrespondenceItem, CorrespondenceSummaryRef, Single } from '@/types/api'

const props = withDefaults(
  defineProps<{
    correspondenceId?: number
    embedded?: boolean
  }>(),
  { embedded: false },
)

const emit = defineEmits<{ deleted: []; duplicate: [] }>()

const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()
const auth = useAuthStore()

const activeId = computed(() => props.correspondenceId ?? Number(route.params.id))

// The panel is opened from a list card whose data is already loaded, so
// seed the details query with that cached list item and render it
// immediately; the fresh detail fetch still replaces it in the
// background. Steps/attachments keep their own spinners meanwhile.
function findCachedListItem(id: number): CorrespondenceItem | undefined {
  for (const prefix of [['correspondences'], ['correspondence-thread']] as const) {
    for (const [, cached] of queryClient.getQueriesData<{ pages?: { data: CorrespondenceItem[] }[] }>({ queryKey: [...prefix] })) {
      const found = cached?.pages?.flatMap((page) => page.data).find((item) => item.id === id)
      if (found) return found
    }
  }
  return undefined
}

const { data: correspondence, isPending, isError } = useQuery({
  queryKey: computed(() => ['correspondence', activeId.value]),
  queryFn: async () => {
    const { data } = await api.get<Single<CorrespondenceItem>>(`/api/v1/correspondences/${activeId.value}`)
    return data.data
  },
  placeholderData: () => findCachedListItem(activeId.value),
  enabled: computed(() => Number.isFinite(activeId.value) && activeId.value > 0),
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
    incompleteAttachmentsCount: Number(related.incomplete_attachments_count ?? 0),
    pendingSteps: related.uncompleted_steps ?? [],
    stepsProgress: related.steps_progress,
  }
}

function goBack(): void {
  void router.push({ name: 'correspondences' })
}

const relationsOpen = ref(false)

function onCorrespondenceSaved(): void {
  void queryClient.invalidateQueries({ queryKey: ['correspondence', activeId.value] })
  void queryClient.invalidateQueries({ queryKey: ['correspondences'] })
}

const confirmDelete = ref(false)
const deleteMutation = useMutation({
  mutationFn: async () => {
    await api.delete(`/api/v1/correspondences/${activeId.value}`)
  },
  onSuccess: () => {
    toast.success('تم حذف المراسلة')
    confirmDelete.value = false
    void queryClient.invalidateQueries({ queryKey: ['correspondences'] })
    if (props.embedded) {
      emit('deleted')
    } else {
      void router.push({ name: 'correspondences' })
    }
  },
  onError: (error) => toast.error(errorMessage(error)),
})
</script>

<template>
  <div :class="embedded ? 'space-y-4' : 'space-y-6'">
    <div class="flex flex-wrap items-center gap-x-2 gap-y-3">
      <div v-if="!embedded" class="flex min-w-0 flex-1 basis-full items-center gap-1 sm:basis-0">
        <h2 class="min-w-0 flex-1 break-words whitespace-pre-line text-lg font-bold sm:text-xl">
          {{ correspondence?.title ?? 'تفاصيل المراسلة' }}
        </h2>
      </div>
      <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        <Button v-if="correspondence?.can_update" variant="outline" size="sm" class="flex-1 sm:flex-none" @click="relationsOpen = true">
          <Waypoints class="size-4" />
          العلاقات
        </Button>
        <Button v-if="auth.hasPermission('correspondences.duplicate')" variant="outline" size="sm" class="flex-1 sm:flex-none" @click="emit('duplicate')">
          <Copy class="size-4" />
          نسخ
        </Button>
        <Button v-if="correspondence?.can_delete" variant="destructive" size="sm" class="flex-1 sm:flex-none" @click="confirmDelete = true">
          <Trash2 class="size-4" />
          حذف
        </Button>
      </div>
    </div>

    <div v-if="isPending" class="flex items-center justify-center gap-2 py-10 text-muted-foreground" role="status" aria-label="جارٍ تحميل المراسلة">
      <Loader2 class="size-6 animate-spin" />
      <span class="text-sm">جارٍ تحميل المراسلة…</span>
    </div>

    <EmptyState
      v-else-if="isError || !correspondence"
      title="تعذّر تحميل المراسلة"
      message="قد يكون المراسلة محذوفاً أو لا تملك صلاحية الوصول إليه."
    >
      <Button variant="outline" size="sm" @click="goBack">عودة للقائمة</Button>
    </EmptyState>

    <template v-else>
      <template v-if="embedded && correspondence.can_update">
        <div class="rounded-xl border bg-card p-4 shadow-sm">
          <StepsSection :key="correspondence.id" :correspondence-id="correspondence.id" :can-manage="correspondence.can_update" compact />
        </div>
        <div class="rounded-xl border bg-card p-4 shadow-sm">
          <AttachmentsSection :key="`att-${correspondence.id}`" :correspondence-id="correspondence.id" :can-manage="correspondence.can_update" compact />
        </div>
        <div class="rounded-xl border bg-card p-4 shadow-sm">
          <CorrespondenceForm
            :correspondence="correspondence"
            compact
            :show-cancel="false"
            @saved="onCorrespondenceSaved"
          />
        </div>
      </template>

      <template v-if="!(embedded && correspondence.can_update)">
      <div class="rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <StepsSection :key="correspondence.id" :correspondence-id="correspondence.id" :can-manage="correspondence.can_update" :compact="embedded" />
      </div>

      <div class="rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <AttachmentsSection :key="`att-${correspondence.id}`" :correspondence-id="correspondence.id" :can-manage="correspondence.can_update" :compact="embedded" />
      </div>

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

        <div :class="embedded ? 'mt-4 space-y-5' : 'mt-4 grid gap-6 lg:grid-cols-2'">
          <section
            v-if="(correspondence.type === 'incoming' ? (correspondence.sender?.name || correspondence.from_id) : (correspondence.receiver?.name || correspondence.to_id)) || correspondence.project_ids.length || correspondence.tag_ids.length || correspondence.follow_ids.length || correspondence.creator"
            class="space-y-2.5"
          >
            <h4 class="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Building2 class="size-4" />
              الأطراف والمشاريع
            </h4>
            <dl :class="embedded ? 'grid gap-3 text-sm break-words' : 'grid gap-3 text-sm break-words sm:grid-cols-2'">
              <div v-if="correspondence.type === 'incoming' ? (correspondence.sender?.name || correspondence.from_id) : (correspondence.receiver?.name || correspondence.to_id)" class="min-w-0">
                <dt class="text-muted-foreground">{{ correspondence.type === 'incoming' ? 'من جهة' : 'إلى جهة' }}</dt>
                <dd class="font-medium">
                  {{
                    correspondence.type === 'incoming'
                      ? (correspondence.sender?.name ?? '—')
                      : (correspondence.receiver?.name ?? '—')
                  }}
                </dd>
              </div>
              <div v-if="correspondence.project_ids.length">
                <dt class="text-muted-foreground">المشاريع</dt>
                <dd class="font-medium">
                  <div class="flex flex-wrap gap-1.5">
                    <Badge
                      v-for="id in correspondence.project_ids"
                      :key="id"
                      variant="outline"
                      class="max-w-full whitespace-normal break-words text-start"
                    >
                      {{ projectOptions.data.value?.find((option) => option.id === id)?.name ?? `#${id}` }}
                    </Badge>
                  </div>
                </dd>
              </div>
              <div v-if="correspondence.tag_ids.length > 0">
                <dt class="text-muted-foreground">التصنيفات</dt>
                <dd class="font-medium">{{ namesByIds(correspondence.tag_ids, tagOptions.data.value ?? []) }}</dd>
              </div>
              <div v-if="correspondence.follow_ids.length > 0">
                <dt class="text-muted-foreground">مسؤولي المتابعة</dt>
                <dd class="font-medium">
                  <div class="flex flex-wrap gap-1.5">
                    <Badge
                      v-for="id in correspondence.follow_ids"
                      :key="id"
                      variant="outline"
                      class="max-w-full truncate border-transparent bg-primary/10 font-semibold text-primary"
                    >
                      {{ userOptions.data.value?.find((option) => option.id === id)?.name ?? `#${id}` }}
                    </Badge>
                  </div>
                </dd>
              </div>
              <div v-if="correspondence.creator">
                <dt class="text-muted-foreground">المنشئ</dt>
                <dd class="font-medium">{{ correspondence.creator.name }}</dd>
              </div>
            </dl>
          </section>

          <section
            v-if="correspondence.ref_no || correspondence.ref_date || correspondence.party_ref_no || correspondence.party_ref_date || correspondence.created_at || correspondence.updated_at"
            class="space-y-2.5"
          >
            <h4 class="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Hash class="size-4" />
              الإشارات والتواريخ
            </h4>
            <dl :class="embedded ? 'grid gap-3 text-sm break-words' : 'grid gap-3 text-sm break-words sm:grid-cols-2'">
              <div v-if="correspondence.ref_no" class="min-w-0">
                <dt class="text-muted-foreground">الإشارة</dt>
                <dd dir="ltr" class="break-words text-end font-medium">{{ correspondence.ref_no }}</dd>
              </div>
              <div v-if="correspondence.ref_date">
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
            <dl :class="embedded ? 'grid gap-3 text-sm break-words' : 'grid gap-3 text-sm break-words sm:grid-cols-2'">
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

          <section v-if="correspondence.content || correspondence.notes" class="space-y-2.5" :class="!embedded && 'lg:col-span-2'">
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
            </div>
          </div>

          <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="flex-1 font-semibold">المراسلات الأبناء ({{ correspondence.children_count ?? 0 }})</h3>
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
            </div>
          </div>
          </div>
        </div>
      </div>

      </template>
    </template>

    <CorrespondenceRelationsDialog v-model:open="relationsOpen" :correspondence-id="activeId" />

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
