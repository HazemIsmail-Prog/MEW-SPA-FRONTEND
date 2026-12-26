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
import Select from '@/components/ui/select/Select.vue'
import Textarea from '@/components/ui/textarea/Textarea.vue'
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
import type { Paginated, Single, Party } from '@/types/api'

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
  queryKey: ['parties', search],
  queryFn: async ({ pageParam = 1 }) => {
    const { data } = await api.get<Paginated<Party>>('/api/v1/parties', {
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
const editing = ref<Party | null>(null)
const errors = ref<Record<string, string[]>>({})
const form = reactive({
  name: '',
  is_active: true,
  letters: {} as Record<string, any>,
})

function openCreate(): void {
  editing.value = null
  errors.value = {}
  form.name = ''
  form.is_active = true
  form.letters = {}
  dialogOpen.value = true
}

function openEdit(party: Party): void {
  editing.value = party
  errors.value = {}
  form.name = party.name
  form.is_active = party.is_active
  form.letters = { ...(party.letters ?? {}) }
  dialogOpen.value = true
}

const saveMutation = useMutation({
  mutationFn: async () => {
    const payload = { name: form.name, is_active: form.is_active, letters: form.letters }
    if (editing.value) {
      const { data } = await api.put<Single<Party>>(`/api/v1/parties/${editing.value.id}`, payload)
      return data.data
    }
    const { data } = await api.post<Single<Party>>('/api/v1/parties', payload)
    return data.data
  },
  onSuccess: () => {
    toast.success(editing.value ? 'تم تحديث الجهة' : 'تم إنشاء الجهة')
    dialogOpen.value = false
    void queryClient.invalidateQueries({ queryKey: ['parties'] })
    void queryClient.invalidateQueries({ queryKey: ['options', 'parties'] })
  },
  onError: (error) => {
    errors.value = fieldErrors(error)
    if (Object.keys(errors.value).length === 0) toast.error(errorMessage(error))
  },
})

const toggleMutation = useMutation({
  mutationFn: async (party: Party) => {
    await api.put(`/api/v1/parties/${party.id}/toggle-active`, {
      is_active: !party.is_active,
    })
  },
  onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['parties'] }),
  onError: (error) => toast.error(errorMessage(error)),
})

const deleting = ref<Party | null>(null)
const deleteMutation = useMutation({
  mutationFn: async (party: Party) => {
    await api.delete(`/api/v1/parties/${party.id}`)
  },
  onSuccess: () => {
    toast.success('تم حذف الجهة')
    deleting.value = null
    void queryClient.invalidateQueries({ queryKey: ['parties'] })
    void queryClient.invalidateQueries({ queryKey: ['options', 'parties'] })
  },
  onError: (error) => toast.error(errorMessage(error)),
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="الجهات" description="الجهات والإدارات المرتبطة بالمراسلات">
      <template #actions>
        <Button @click="openCreate">
          <Plus class="size-4" />
          جهة جديدة
        </Button>
      </template>
    </PageHeader>

    <div class="relative max-w-sm">
      <Search class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input v-model="searchInput" placeholder="بحث باسم الجهة…" class="ps-9" />
    </div>

    <div v-if="isPending" class="space-y-2">
      <Skeleton v-for="i in 5" :key="i" class="h-12 w-full" />
    </div>
    <EmptyState v-else-if="isError" title="تعذّر تحميل الجهات" message="تحقق من الاتصال بالخادم ثم حاول مرة أخرى." :retry="() => queryClient.invalidateQueries()" />
    <EmptyState v-else-if="items.length === 0" title="لا توجد جهات" message="لم يتم العثور على جهات مطابقة." />

    <template v-else>
    <div class="hidden rounded-lg border bg-card md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>الجهة</TableHead>
            <TableHead>الحالة</TableHead>
            <TableHead class="text-end">إجراءات</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="party in items" :key="party.id">
            <TableCell class="font-medium">
              {{ party.name }}
              <table v-if="party.letters" class="mt-1 w-full text-xs text-muted-foreground">
                <tbody>
                  <tr v-for="(value, key) in party.letters" :key="key">
                    <td class="pe-2 font-medium">{{ key }}</td>
                    <td class="whitespace-pre-line">{{ value }}</td>
                  </tr>
                </tbody>
              </table>
            </TableCell>
            <TableCell>
              <div class="flex items-center gap-2">
                <Switch
                  :model-value="party.is_active"
                  :disabled="toggleMutation.isPending.value"
                  @update:model-value="toggleMutation.mutate(party)"
                />
              </div>
            </TableCell>
            <TableCell>
              <div class="flex items-center justify-end gap-1">
                <Button variant="ghost" size="icon" aria-label="تعديل" @click="openEdit(party)">
                  <Pencil class="size-4" />
                </Button>
                <Button variant="ghost" size="icon" aria-label="حذف" @click="deleting = party">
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
        v-for="party in items"
        :key="`mobile-${party.id}`"
        class="rounded-lg border bg-card p-4 shadow-sm"
      >
        <div class="flex items-center justify-between gap-3">
          <p class="min-w-0 break-words text-start text-base font-medium text-foreground">{{ party.name }}</p>
          <table v-if="party.letters" class="mt-1 w-full text-xs text-muted-foreground">
            <tbody>
              <tr v-for="(value, key) in party.letters" :key="key">
                <td class="pe-2 font-medium">{{ key }}</td>
                <td class="whitespace-pre-line">{{ value }}</td>
              </tr>
            </tbody>
          </table>
          <Switch
            :model-value="party.is_active"
            :disabled="toggleMutation.isPending.value"
            @update:model-value="toggleMutation.mutate(party)"
            class="shrink-0"
          />
        </div>

        <div class="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t pt-3">
          <Button variant="outline" size="sm" aria-label="تعديل" @click="openEdit(party)">
            <Pencil class="size-4" />
            تعديل
          </Button>
          <Button variant="outline" size="sm" class="text-destructive" aria-label="حذف" @click="deleting = party">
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
      finished-label="تم تحميل جميع الجهات"
      @load-more="fetchNextPage()"
    />

    <Dialog v-model:open="dialogOpen" :title="editing ? 'تعديل جهة' : 'جهة جديدة'">
      <form class="space-y-4" @submit.prevent="saveMutation.mutate()">
        <div class="space-y-2">
          <Label for="party-name">اسم الجهة</Label>
          <Input id="party-name" v-model="form.name" />
          <FieldError :message="errors.name?.[0]" />
        </div>
        <table class="w-full text-sm">
          <tbody>
            <tr>
              <td class="py-1 pe-2"><Label>بادئة</Label></td>
              <td class="py-1">            <Input v-model="form.letters.prefix" required /></td>
            </tr>
            <tr>
              <td class="py-1 pe-2"><Label>اسم</Label></td>
              <td class="py-1"><Input v-model="form.letters.name" /></td>
            </tr>
            <tr>
              <td class="py-1 pe-2"><Label>لاحقة</Label></td>
              <td class="py-1">            <Input v-model="form.letters.postfix" required /></td>
            </tr>
            <tr>
              <td class="py-1 pe-2"><Label>مرسل</Label></td>
              <td class="py-1"><Input v-model="form.letters.sender" /></td>
            </tr>
            <tr>
              <td class="py-1 pe-2"><Label>is internal</Label></td>
              <td class="py-1">
                <Select v-model="form.letters['is internal']" :options="[{ value: 'true', label: 'true' }, { value: 'false', label: 'false' }]" />
              </td>
            </tr>
            <tr>
              <td class="py-1 pe-2"><Label>requires code</Label></td>
              <td class="py-1">
                <Select v-model="form.letters['requires code']" :options="[{ value: 'true', label: 'true' }, { value: 'false', label: 'false' }]" />
              </td>
            </tr>
            <tr>
              <td class="py-1 pe-2 align-top"><Label>عنوان</Label></td>
              <td class="py-1"><Textarea v-model="form.letters.address" /></td>
            </tr>
            <tr>
              <td class="py-1 pe-2 align-top"><Label>نسخة إلى</Label></td>
              <td class="py-1"><Textarea v-model="form.letters['copy to']" /></td>
            </tr>
          </tbody>
        </table>
        <label class="flex items-center gap-3 text-sm font-medium">
          <Switch v-model="form.is_active" />
          مفعّلة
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
      title="حذف الجهة"
      :message="`سيتم حذف الجهة «${deleting?.name ?? ''}» نهائياً. هل أنت متأكد؟`"
      confirm-label="حذف"
      destructive
      :loading="deleteMutation.isPending.value"
      @update:open="(value) => { if (!value) deleting = null }"
      @confirm="deleting && deleteMutation.mutate(deleting)"
    />
  </div>
</template>
