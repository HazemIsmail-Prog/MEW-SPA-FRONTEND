<script setup lang="ts">
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/vue-query'
import { Pencil, Plus, Search, Trash2 } from 'lucide-vue-next'
import { computed, reactive, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FieldError from '@/components/common/FieldError.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import InfiniteScrollSentinel from '@/components/common/InfiniteScrollSentinel.vue'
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
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { debounce } from '@/lib/utils'
import type { Project, Paginated, Single } from '@/types/api'

const queryClient = useQueryClient()

const searchInput = ref('')
const search = ref('')
const perPage = 10

watch(
  searchInput,
  debounce(() => {
    search.value = searchInput.value
  }, 400),
)

const { data, isPending, isError, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
  queryKey: ['projects', search],
  queryFn: async ({ pageParam = 1 }) => {
    const { data } = await api.get<Paginated<Project>>('/api/v1/projects', {
      params: { search: search.value || undefined, page: pageParam, per_page: perPage },
    })
    return data
  },
  initialPageParam: 1,
  getNextPageParam: (lastPage) =>
    lastPage.meta.current_page < lastPage.meta.last_page ? lastPage.meta.current_page + 1 : undefined,
})

const items = computed(() => data.value?.pages.flatMap((page) => page.data) ?? [])

const dialogOpen = ref(false)
const editing = ref<Project | null>(null)
const errors = ref<Record<string, string[]>>({})
const form = reactive({ name: '', is_active: true })

function openCreate(): void {
  editing.value = null
  errors.value = {}
  form.name = ''
  form.is_active = true
  dialogOpen.value = true
}

function openEdit(project: Project): void {
  editing.value = project
  errors.value = {}
  form.name = project.name
  form.is_active = project.is_active
  dialogOpen.value = true
}

function payload() {
  return {
    name: form.name,
    is_active: form.is_active,
  }
}

const saveMutation = useMutation({
  mutationFn: async () => {
    if (editing.value) {
      const { data } = await api.put<Single<Project>>(`/api/v1/projects/${editing.value.id}`, payload())
      return data.data
    }
    const { data } = await api.post<Single<Project>>('/api/v1/projects', payload())
    return data.data
  },
  onSuccess: () => {
    toast.success(editing.value ? 'تم تحديث المشروع' : 'تم إنشاء المشروع')
    dialogOpen.value = false
    void queryClient.invalidateQueries({ queryKey: ['projects'] })
    void queryClient.invalidateQueries({ queryKey: ['options', 'projects'] })
  },
  onError: (error) => {
    errors.value = fieldErrors(error)
    if (Object.keys(errors.value).length === 0) toast.error(errorMessage(error))
  },
})

const toggleMutation = useMutation({
  mutationFn: async (project: Project) => {
    const { data } = await api.put<Single<Project>>(`/api/v1/projects/${project.id}/toggle-active`, {
      is_active: !project.is_active,
    })
    return data.data
  },
  onSuccess: () => {
    void queryClient.invalidateQueries({ queryKey: ['projects'] })
  },
  onError: (error) => toast.error(errorMessage(error)),
})

const deleting = ref<Project | null>(null)
const deleteMutation = useMutation({
  mutationFn: async (project: Project) => {
    await api.delete(`/api/v1/projects/${project.id}`)
  },
  onSuccess: () => {
    toast.success('تم حذف المشروع')
    deleting.value = null
    void queryClient.invalidateQueries({ queryKey: ['projects'] })
    void queryClient.invalidateQueries({ queryKey: ['options', 'projects'] })
  },
  onError: (error) => toast.error(errorMessage(error)),
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="المشاريع" description="إدارة المشاريع">
      <template #actions>
        <Button @click="openCreate">
          <Plus class="size-4" />
          مشروع جديد
        </Button>
      </template>
    </PageHeader>

    <div class="relative max-w-sm">
      <Search class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input v-model="searchInput" placeholder="بحث باسم المشروع…" class="ps-9" />
    </div>

    <div v-if="isPending" class="space-y-2">
      <Skeleton v-for="i in 5" :key="i" class="h-12 w-full" />
    </div>

    <EmptyState v-else-if="isError" title="تعذّر تحميل المشاريع" message="تحقق من الاتصال بالخادم ثم حاول مرة أخرى." :retry="() => queryClient.invalidateQueries()" />
    <EmptyState v-else-if="items.length === 0" title="لا توجد عقود" message="لم يتم العثور على مشاريع مطابقة." />

    <template v-else>
    <div class="hidden rounded-lg border bg-card md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>المشروع</TableHead>
            <TableHead>الحالة</TableHead>
            <TableHead class="text-end">إجراءات</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="project in items" :key="project.id">
            <TableCell class="font-medium">{{ project.name }}</TableCell>
            <TableCell>
              <div class="flex items-center gap-2">
                <Switch
                  :model-value="project.is_active"
                  :disabled="toggleMutation.isPending.value"
                  @update:model-value="toggleMutation.mutate(project)"
                />
              </div>
            </TableCell>
            <TableCell>
              <div class="flex items-center justify-end gap-1">
                <Button variant="ghost" size="icon" aria-label="تعديل" @click="openEdit(project)">
                  <Pencil class="size-4" />
                </Button>
                <Button variant="ghost" size="icon" aria-label="حذف" @click="deleting = project">
                  <Trash2 class="size-4 text-destructive" />
                </Button>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>

    <div class="space-y-3 md:hidden">
      <article
        v-for="project in items"
        :key="`mobile-${project.id}`"
        class="rounded-lg border bg-card p-4 shadow-sm"
      >
        <div class="flex items-center justify-between gap-3">
          <p class="min-w-0 break-words text-start text-base font-medium text-foreground">{{ project.name }}</p>
          <Switch
            :model-value="project.is_active"
            :disabled="toggleMutation.isPending.value"
            @update:model-value="toggleMutation.mutate(project)"
            class="shrink-0"
          />
        </div>

        <div class="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t pt-3">
          <Button variant="outline" size="sm" aria-label="تعديل" @click="openEdit(project)">
            <Pencil class="size-4" />
            تعديل
          </Button>
          <Button variant="outline" size="sm" class="text-destructive" aria-label="حذف" @click="deleting = project">
            <Trash2 class="size-4" />
            حذف
          </Button>
        </div>
      </article>
    </div>
    </template>

    <InfiniteScrollSentinel
      v-if="items.length > 0"
      :has-next-page="hasNextPage"
      :is-fetching-next-page="isFetchingNextPage"
      :item-count="items.length"
      finished-label="تم تحميل جميع المشاريع"
      @load-more="fetchNextPage()"
    />

    <Dialog v-model:open="dialogOpen" :title="editing ? 'تعديل مشروع' : 'مشروع جديد'">
      <form class="space-y-4" @submit.prevent="saveMutation.mutate()">
        <div class="space-y-2">
          <Label for="project-name">اسم المشروع</Label>
          <Input id="project-name" v-model="form.name" placeholder="اسم المشروع" />
          <FieldError :message="errors.name?.[0]" />
        </div>
        <label class="flex items-center gap-3 text-sm font-medium">
          <Switch v-model="form.is_active" />
          مفعّل
        </label>
        <div class="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="outline" @click="dialogOpen = false">إلغاء</Button>
          <Button type="submit" :disabled="saveMutation.isPending.value">
            {{ editing ? 'حفظ التعديلات' : 'إنشاء' }}
          </Button>
        </div>
      </form>
    </Dialog>

    <ConfirmDialog
      :open="deleting !== null"
      title="حذف المشروع"
      :message="`سيتم حذف المشروع «${deleting?.name ?? ''}» نهائياً. هل أنت متأكد؟`"
      confirm-label="حذف"
      destructive
      :loading="deleteMutation.isPending.value"
      @update:open="(value) => { if (!value) deleting = null }"
      @confirm="deleting && deleteMutation.mutate(deleting)"
    />
  </div>
</template>
