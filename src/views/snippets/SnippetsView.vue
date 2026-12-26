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
import Badge from '@/components/ui/badge/Badge.vue'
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
import { debounce } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'
import type { Paginated, Single, Snippet } from '@/types/api'

const auth = useAuthStore()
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
  queryKey: ['snippets', 'list', search],
  queryFn: async ({ pageParam = 1 }) => {
    const { data } = await api.get<Paginated<Snippet>>('/api/v1/snippets', {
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
const editing = ref<Snippet | null>(null)
const errors = ref<Record<string, string[]>>({})
const form = reactive({ content: '', is_global: false })

function canManage(snippet: Snippet): boolean {
  return (
    snippet.user_id === auth.user?.id ||
    (snippet.is_global && auth.hasPermission('snippets.global'))
  )
}

function openCreate(): void {
  editing.value = null
  errors.value = {}
  form.content = ''
  form.is_global = false
  dialogOpen.value = true
}

function openEdit(snippet: Snippet): void {
  editing.value = snippet
  errors.value = {}
  form.content = snippet.content
  form.is_global = snippet.is_global
  dialogOpen.value = true
}

const saveMutation = useMutation({
  mutationFn: async () => {
    if (editing.value) {
      const { data } = await api.put<Single<Snippet>>(`/api/v1/snippets/${editing.value.id}`, { ...form })
      return data.data
    }
    const { data } = await api.post<Single<Snippet>>('/api/v1/snippets', { ...form })
    return data.data
  },
  onSuccess: () => {
    toast.success(editing.value ? 'تم تحديث النص' : 'تم إنشاء النص')
    dialogOpen.value = false
    void queryClient.invalidateQueries({ queryKey: ['snippets'] })
  },
  onError: (error) => {
    errors.value = fieldErrors(error)
    if (Object.keys(errors.value).length === 0) toast.error(errorMessage(error))
  },
})

const deleting = ref<Snippet | null>(null)
const deleteMutation = useMutation({
  mutationFn: async (snippet: Snippet) => {
    await api.delete(`/api/v1/snippets/${snippet.id}`)
  },
  onSuccess: () => {
    toast.success('تم حذف النص')
    deleting.value = null
    void queryClient.invalidateQueries({ queryKey: ['snippets'] })
  },
  onError: (error) => toast.error(errorMessage(error)),
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader
      title="النصوص الجاهزة"
      description="عباراتك المتكررة — افتح أي حقل نصي واضغط Shift مرتين سريعاً لإدراج أحدها في النهاية"
    >
      <template #actions>
        <Button @click="openCreate">
          <Plus class="size-4" />
          نص جديد
        </Button>
      </template>
    </PageHeader>

    <div class="relative max-w-sm">
      <Search class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input v-model="searchInput" placeholder="بحث في الكلمات…" class="ps-9" />
    </div>

    <div v-if="isPending" class="space-y-2">
      <Skeleton v-for="i in 5" :key="i" class="h-12 w-full" />
    </div>
    <EmptyState v-else-if="isError" title="تعذّر تحميل النصوص" message="تحقق من الاتصال بالخادم ثم حاول مرة أخرى." :retry="() => queryClient.invalidateQueries()" />
    <EmptyState
      v-else-if="items.length === 0"
      title="لا توجد نصوص جاهزة"
      message="أنشئ أول نص متكرر لك وستجده عند الضغط مرتين على Shift داخل أي حقل."
    />

    <template v-else>
    <div class="hidden rounded-lg border bg-card md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>الكلمة / النص</TableHead>
            <TableHead>عام</TableHead>
            <TableHead class="text-end">إجراءات</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="snippet in items" :key="snippet.id">
            <TableCell class="max-w-md">
              <p class="whitespace-pre-line font-medium">{{ snippet.content }}</p>
            </TableCell>
            <TableCell>
              <Badge v-if="snippet.is_global" variant="secondary">عام</Badge>
              <span v-else class="text-muted-foreground">—</span>
            </TableCell>
            <TableCell>
              <div v-if="canManage(snippet)" class="flex items-center justify-end gap-1">
                <Button variant="ghost" size="icon" aria-label="تعديل" @click="openEdit(snippet)">
                  <Pencil class="size-4" />
                </Button>
                <Button variant="ghost" size="icon" aria-label="حذف" @click="deleting = snippet">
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
        v-for="snippet in items"
        :key="`mobile-${snippet.id}`"
        class="rounded-lg border bg-card p-4 shadow-sm"
      >
        <div class="flex flex-wrap items-start justify-between gap-2">
          <p class="min-w-0 flex-1 basis-48 break-words whitespace-pre-line font-medium">{{ snippet.content }}</p>
          <Badge v-if="snippet.is_global" variant="secondary" class="shrink-0">عام</Badge>
        </div>

        <div v-if="canManage(snippet)" class="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t pt-3">
          <Button variant="outline" size="sm" aria-label="تعديل" @click="openEdit(snippet)">
            <Pencil class="size-4" />
            تعديل
          </Button>
          <Button variant="outline" size="sm" class="text-destructive" aria-label="حذف" @click="deleting = snippet">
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
      finished-label="تم تحميل جميع النصوص"
      @load-more="fetchNextPage()"
    />

    <Dialog v-model:open="dialogOpen" :title="editing ? 'تعديل نص' : 'نص جديد'">
      <form class="space-y-4" @submit.prevent="saveMutation.mutate()">
        <div class="space-y-2">
          <Label for="snippet-content">الكلمة / النص</Label>
          <Textarea id="snippet-content" v-model="form.content" placeholder="اكتب الكلمة أو العبارة…" />
          <FieldError :message="errors.content?.[0]" />
        </div>
        <label v-if="auth.hasPermission('snippets.global')" class="flex items-center gap-2 text-sm font-medium">
          <Switch v-model="form.is_global" />
          جعله عاماً متاحاً لكل المستخدمين
        </label>
        <div class="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="outline" @click="dialogOpen = false">إلغاء</Button>
          <Button type="submit" :disabled="saveMutation.isPending.value">
            {{ editing ? 'حفظ التعديلات' : 'إنشاء النص' }}
          </Button>
        </div>
      </form>
    </Dialog>

    <ConfirmDialog
      :open="deleting !== null"
      title="حذف النص"
      :message="`سيتم حذف النص «${deleting?.content ?? ''}» نهائياً. هل أنت متأكد؟`"
      confirm-label="حذف"
      destructive
      :loading="deleteMutation.isPending.value"
      @update:open="(value) => { if (!value) deleting = null }"
      @confirm="deleting && deleteMutation.mutate(deleting)"
    />
  </div>
</template>
