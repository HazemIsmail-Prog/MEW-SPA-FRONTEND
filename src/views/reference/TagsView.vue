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
import type { Paginated, Single, Tag } from '@/types/api'

const queryClient = useQueryClient()
const searchInput = ref('')
const search = ref('')

watch(
  searchInput,
  debounce(() => {
    search.value = searchInput.value
  }, 400),
)

const { data, isPending, isError, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
  queryKey: ['tags', search],
  queryFn: async ({ pageParam = 1 }) => {
    const { data } = await api.get<Paginated<Tag>>('/api/v1/tags', {
      params: { search: search.value || undefined, page: pageParam, per_page: 10 },
    })
    return data
  },
  initialPageParam: 1,
  getNextPageParam: (lastPage) =>
    lastPage.meta.current_page < lastPage.meta.last_page ? lastPage.meta.current_page + 1 : undefined,
})

const items = computed(() => data.value?.pages.flatMap((page) => page.data) ?? [])

const dialogOpen = ref(false)
const editing = ref<Tag | null>(null)
const errors = ref<Record<string, string[]>>({})
const form = reactive({ name: '', is_active: true })

function openCreate(): void {
  editing.value = null
  errors.value = {}
  form.name = ''
  form.is_active = true
  dialogOpen.value = true
}

function openEdit(tag: Tag): void {
  editing.value = tag
  errors.value = {}
  form.name = tag.name
  form.is_active = tag.is_active
  dialogOpen.value = true
}

const saveMutation = useMutation({
  mutationFn: async () => {
    if (editing.value) {
      const { data } = await api.put<Single<Tag>>(`/api/v1/tags/${editing.value.id}`, { ...form })
      return data.data
    }
    const { data } = await api.post<Single<Tag>>('/api/v1/tags', { ...form })
    return data.data
  },
  onSuccess: () => {
    toast.success(editing.value ? 'تم تحديث التصنيف' : 'تم إنشاء التصنيف')
    dialogOpen.value = false
    void queryClient.invalidateQueries({ queryKey: ['tags'] })
    void queryClient.invalidateQueries({ queryKey: ['options', 'tags'] })
  },
  onError: (error) => {
    errors.value = fieldErrors(error)
    if (Object.keys(errors.value).length === 0) toast.error(errorMessage(error))
  },
})

const toggleMutation = useMutation({
  mutationFn: async (tag: Tag) => {
    await api.put(`/api/v1/tags/${tag.id}/toggle-active`, { is_active: !tag.is_active })
  },
  onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['tags'] }),
  onError: (error) => toast.error(errorMessage(error)),
})

const deleting = ref<Tag | null>(null)
const deleteMutation = useMutation({
  mutationFn: async (tag: Tag) => {
    await api.delete(`/api/v1/tags/${tag.id}`)
  },
  onSuccess: () => {
    toast.success('تم حذف التصنيف')
    deleting.value = null
    void queryClient.invalidateQueries({ queryKey: ['tags'] })
    void queryClient.invalidateQueries({ queryKey: ['options', 'tags'] })
  },
  onError: (error) => toast.error(errorMessage(error)),
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="التصنيفات" description="تصنيفات المراسلات القابلة للتصفية">
      <template #actions>
        <Button @click="openCreate">
          <Plus class="size-4" />
          تصنيف جديد
        </Button>
      </template>
    </PageHeader>

    <div class="relative max-w-sm">
      <Search class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input v-model="searchInput" placeholder="بحث باسم التصنيف…" class="ps-9" />
    </div>

    <div v-if="isPending" class="space-y-2">
      <Skeleton v-for="i in 5" :key="i" class="h-12 w-full" />
    </div>
    <EmptyState v-else-if="isError" title="تعذّر تحميل التصنيفات" message="تحقق من الاتصال بالخادم ثم حاول مرة أخرى." :retry="() => queryClient.invalidateQueries()" />
    <EmptyState v-else-if="items.length === 0" title="لا توجد تصنيفات" message="لم يتم العثور على تصنيفات مطابقة." />

    <template v-else>
    <div class="hidden rounded-lg border bg-card md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>التصنيف</TableHead>
            <TableHead>الحالة</TableHead>
            <TableHead class="text-end">إجراءات</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="tag in items" :key="tag.id">
            <TableCell class="font-medium">
              {{ tag.name }}
            </TableCell>
            <TableCell>
              <div class="flex items-center gap-2">
                <Switch
                  :model-value="tag.is_active"
                  :disabled="toggleMutation.isPending.value"
                  @update:model-value="toggleMutation.mutate(tag)"
                />
              </div>
            </TableCell>
            <TableCell>
              <div class="flex items-center justify-end gap-1">
                <Button variant="ghost" size="icon" aria-label="تعديل" @click="openEdit(tag)">
                  <Pencil class="size-4" />
                </Button>
                <Button variant="ghost" size="icon" aria-label="حذف" @click="deleting = tag">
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
        v-for="tag in items"
        :key="`mobile-${tag.id}`"
        class="rounded-lg border bg-card p-4 shadow-sm"
      >
        <div class="flex items-center justify-between gap-3">
          <p class="min-w-0 break-words text-start text-base font-medium text-foreground">{{ tag.name }}</p>
          <div class="flex shrink-0 items-center gap-2">
            <Switch
              :model-value="tag.is_active"
              :disabled="toggleMutation.isPending.value"
              @update:model-value="toggleMutation.mutate(tag)"
            />
          </div>
        </div>

        <div class="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t pt-3">
          <Button variant="outline" size="sm" aria-label="تعديل" @click="openEdit(tag)">
            <Pencil class="size-4" />
            تعديل
          </Button>
          <Button variant="outline" size="sm" class="text-destructive" aria-label="حذف" @click="deleting = tag">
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
      finished-label="تم تحميل جميع التصنيفات"
      @load-more="fetchNextPage()"
    />

    <Dialog v-model:open="dialogOpen" :title="editing ? 'تعديل تصنيف' : 'تصنيف جديد'">
      <form class="space-y-4" @submit.prevent="saveMutation.mutate()">
        <div class="space-y-2">
          <Label for="tag-name">اسم التصنيف</Label>
          <Input id="tag-name" v-model="form.name" />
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
      title="حذف التصنيف"
      :message="`سيتم حذف التصنيف «${deleting?.name ?? ''}» نهائياً. هل أنت متأكد؟`"
      confirm-label="حذف"
      destructive
      :loading="deleteMutation.isPending.value"
      @update:open="(value) => { if (!value) deleting = null }"
      @confirm="deleting && deleteMutation.mutate(deleting)"
    />
  </div>
</template>
