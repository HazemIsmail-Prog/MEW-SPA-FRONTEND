<script setup lang="ts">
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Copy, Eye, List, ListOrdered, Pencil, Pilcrow, Plus, Search, Table2, Trash2 } from 'lucide-vue-next'
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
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
import UserSelect from '@/components/common/UserSelect.vue'
import LetterQuickPreview from './LetterQuickPreview.vue'
import { useAuthStore } from '@/stores/auth'
import type { Letter, Paginated, Party, Single } from '@/types/api'

const auth = useAuthStore()
const router = useRouter()
const queryClient = useQueryClient()

const searchInput = ref('')
const fileNumber = ref('')
const search = ref('')
const fileId = ref('')

watch(
  searchInput,
  debounce(() => {
    search.value = searchInput.value
  }, 400),
)

watch(
  fileNumber,
  debounce(() => {
    fileId.value = fileNumber.value
  }, 400),
)

const { data, isPending, isError, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
  queryKey: ['letters', search, fileId],
  queryFn: async ({ pageParam = 1 }) => {
    const { data } = await api.get<Paginated<Letter>>('/api/v1/letters', {
      params: {
        search: search.value || undefined,
        id: fileId.value || undefined,
        page: pageParam,
        per_page: 10,
      },
    })
    return data
  },
  initialPageParam: 1,
  getNextPageParam: (lastPage) =>
    lastPage.meta.current_page < lastPage.meta.last_page ? lastPage.meta.current_page + 1 : undefined,
})

const items = computed(() => data.value?.pages.flatMap((page) => page.data) ?? [])

function canEdit(letter: Letter): boolean {
  return letter.user_id === auth.user?.id || auth.hasPermission('letters.update')
}

function canDelete(letter: Letter): boolean {
  return letter.user_id === auth.user?.id || auth.hasPermission('letters.delete')
}

function canDuplicate(letter: Letter): boolean {
  return (
    auth.hasPermission('letters.duplicate') &&
    (letter.user_id === auth.user?.id || auth.hasPermission('letters.viewAll'))
  )
}

function openPreview(letter: Letter): void {
  window.open(router.resolve({ name: 'letters-preview', params: { id: letter.id } }).href, '_blank')
}



const dialogOpen = ref(false)
const showAttention = ref(false)
const editing = ref<Letter | null>(null)

const partiesQuery = useQuery({
  queryKey: ['parties-for-letters'],
  queryFn: async () => {
    const all: Party[] = []
    let page = 1
    let lastPage = 1
    do {
      const { data } = await api.get<Paginated<Party>>('/api/v1/parties', {
        params: { per_page: 100, page },
      })
      all.push(...data.data)
      lastPage = data.meta.last_page
      page += 1
    } while (page <= lastPage)
    return all
  },
})

const partySearch = ref('')
const partyPickerOpen = ref(false)
const partyPickerTarget = ref<'receiver' | 'sender'>('receiver')
const filteredParties = computed(() => {
  const q = partySearch.value.trim().toLowerCase()
  const list = (partiesQuery.data.value ?? []).filter((party) => !!party.letters && Object.keys(party.letters).length > 0)
  if (!q) return list
  return list.filter((party) => {
    const letters = party.letters ?? {}
    const haystack = [party.name, ...Object.values(letters)].join(' ').toLowerCase()
    return haystack.includes(q)
  })
})

function valueFromLetters(party: Party, keys: string[]): string | undefined {
  const letters = party.letters ?? {}
  for (const key of keys) {
    if (letters[key] !== undefined && letters[key] !== null && String(letters[key]).trim() !== '') {
      return String(letters[key])
    }
  }
  return undefined
}

function selectParty(party: Party): void {
  if (partyPickerTarget.value === 'sender') {
    form.sender = valueFromLetters(party, ['sender', 'name']) ?? party.name
    return
  }
  const prefix = valueFromLetters(party, ['prefix', 'letters_prefix'])
  const postfix = valueFromLetters(party, ['postfix', 'suffix', 'letters_postfix'])
  const name = valueFromLetters(party, ['name', 'receiver', 'letters_name'])
  const address = valueFromLetters(party, ['address', 'letters_address'])
  form.prefix = prefix ?? ''
  form.suffix = postfix ?? ''
  form.receiver = name ?? party.name
  form.address = address ?? ''
  const attentionPrefix = valueFromLetters(party, ['attention_prefix'])
  const attentionTo = valueFromLetters(party, ['attention_to'])
  const attentionPostfix = valueFromLetters(party, ['attention_postfix', 'attention_suffix'])
  const copyTo = valueFromLetters(party, ['copy to', 'copyTo', 'copy_to'])
  const sender = valueFromLetters(party, ['sender'])
  const isInternal = valueFromLetters(party, ['is internal', 'internal'])
  const requiresCode = valueFromLetters(party, ['requires code', 'requires_code', 'code'])
  form.sender = sender ?? ''
  form.attention_prefix = attentionPrefix ?? ''
  form.attention_to = attentionTo ?? ''
  form.attention_suffix = attentionPostfix ?? ''
  form.copyTo = copyTo ?? ''
  if (isInternal !== undefined) form.internal = String(isInternal).toLowerCase() === 'true'
  if (requiresCode !== undefined) form.code = String(requiresCode).toLowerCase() === 'true'
  partySearch.value = form.receiver
}

const errors = ref<Record<string, string[]>>({})
const form = reactive({
  sender: '',
  prefix: 'السادة',
  suffix: undefined as string | undefined,
  receiver: '',
  attention_prefix: 'السادة',
  attention_to: '',
  attention_suffix: undefined as string | undefined,
  subject: '',
  address: '',
  copyTo: '',
  official: false,
  internal: false,
  code: false,
  has_attachments: undefined as boolean | undefined,
  preferred_pages: 'auto' as string,
  user_id: undefined as string | undefined,
})

type BodySectionType = 'paragraph' | 'bullets' | 'ordered' | 'table'

interface BodySection {
  id: number
  type: BodySectionType
  text: string
  rows: string[][]
}

const sectionTypeLabels: Record<BodySectionType, string> = {
  paragraph: 'فقرة',
  bullets: 'قائمة نقطية',
  ordered: 'قائمة مرقمة',
  table: 'جدول',
}

let nextSectionId = 0

function defaultTableRows(): string[][] {
  return [
    ['', '', ''],
    ['', '', ''],
    ['', '', ''],
  ]
}

function newBodySection(type: BodySectionType, text = '', rows?: string[][]): BodySection {
  return {
    id: ++nextSectionId,
    type,
    text,
    rows: type === 'table' ? (rows && rows.length > 0 ? rows : defaultTableRows()) : [],
  }
}

// The body is edited as stacked sections; each new letter starts with a
// single normal paragraph section, and existing HTML is split into one
// section per top-level block.
const bodySections = ref<BodySection[]>([newBodySection('paragraph')])

function elementText(element: Element): string {
  return ((element as HTMLElement).innerText ?? element.textContent ?? '').trim()
}

function parseBodySections(html: string | null | undefined): BodySection[] {
  if (!html?.trim()) {
    return [newBodySection('paragraph')]
  }

  const doc = new DOMParser().parseFromString(html, 'text/html')
  const blocks = Array.from(doc.body.children)

  if (blocks.length === 0) {
    return [newBodySection('paragraph', elementText(doc.body))]
  }

  return blocks.map((element) => {
    if (element.tagName === 'TABLE') {
      const parsedRows = Array.from(element.querySelectorAll('tr')).map((row) =>
        Array.from(row.children).map((cell) => cell.textContent?.trim() ?? ''),
      )
      const maxColumns = Math.max(0, ...parsedRows.map((row) => row.length))
      const rows = parsedRows.map((row) =>
        row.length < maxColumns ? [...row, ...Array.from({ length: maxColumns - row.length }, () => '')] : row,
      )
      return newBodySection('table', '', rows.length > 0 ? rows : undefined)
    }

    if (element.tagName === 'UL' || element.tagName === 'OL') {
      const type: BodySectionType = element.tagName === 'UL' ? 'bullets' : 'ordered'
      const items = Array.from(element.querySelectorAll(':scope > li')).map((item) => elementText(item))
      return newBodySection(type, items.join('\n'))
    }

    return newBodySection('paragraph', elementText(element))
  })
}

function addSectionAfter(index: number, type: BodySectionType): void {
  bodySections.value.splice(index + 1, 0, newBodySection(type))
}

function removeSection(index: number): void {
  if (bodySections.value.length > 1) {
    bodySections.value.splice(index, 1)
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function sectionToHtml(section: BodySection): string {
  if (section.type === 'table') {
    const rawRows = section.rows.length > 0 ? section.rows : defaultTableRows()
    const maxColumns = Math.max(0, ...rawRows.map((row) => row.length))
    const rows = rawRows.map((row) =>
      row.length < maxColumns ? [...row, ...Array.from({ length: maxColumns - row.length }, () => '')] : row,
    )
    const body = rows
      .map(
        (row, rowIndex) =>
          `<tr>${row.map((cell) => (rowIndex === 0 ? `<th><p>${escapeHtml(cell)}</p></th>` : `<td><p>${escapeHtml(cell)}</p></td>`)).join('')}</tr>`,
      )
      .join('')
    return `<table><tbody>${body}</tbody></table>`
  }

  const lines = section.text.split('\n').map((line) => line.trim()).filter((line) => line !== '')

  if (section.type === 'bullets' || section.type === 'ordered') {
    const tag = section.type === 'bullets' ? 'ul' : 'ol'
    const items = (lines.length > 0 ? lines : ['', '']).map((line) => `<li>${escapeHtml(line)}</li>`).join('')
    return `<${tag}>${items}</${tag}>`
  }

  if (lines.length === 0) return '<p></p>'
  return lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')
}

function combinedBody(): string {
  const html = bodySections.value.map((section) => sectionToHtml(section)).join('')
  return html.trim() ? html : '<p></p>'
}

const previewLetter = computed(() => ({
  ...form,
  id: editing.value?.id ?? null,
  body: combinedBody(),
}))

function addTableRow(section: BodySection): void {
  const columns = section.rows[0]?.length ?? 3
  section.rows.push(Array.from({ length: columns }, () => ''))
}

function addTableColumn(section: BodySection): void {
  section.rows = section.rows.map((row) => [...row, ''])
}

function resetForm(): void {
  form.sender = ''
  form.prefix = ''
  form.receiver = ''
  form.suffix = undefined
  form.attention_prefix = ''
  form.attention_to = ''
  showAttention.value = false
  form.attention_suffix = undefined
  form.subject = ''
  bodySections.value = [newBodySection('paragraph')]
  form.address = ''
  form.copyTo = ''
  form.official = false
  form.internal = false
  form.code = false
  form.has_attachments = true
  form.preferred_pages = 'auto'
  form.user_id = undefined
}

function openWizard(): void {
  editing.value = null
  errors.value = {}
  resetForm()
  form.has_attachments = true
  dialogOpen.value = true
}

function fillForm(letter: Letter): void {
  form.sender = letter.sender
  form.prefix = letter.prefix
  form.receiver = letter.receiver
  form.suffix = letter.suffix
  form.attention_prefix = letter.attention_prefix ?? ''
  form.attention_to = letter.attention_to ?? ''
  showAttention.value = !!letter.attention_to
  form.attention_suffix = letter.attention_suffix ?? undefined
  form.subject = letter.subject
  bodySections.value = parseBodySections(letter.body)
  form.address = letter.address ?? ''
  form.copyTo = letter.copyTo
  form.official = letter.official
  form.internal = letter.internal
  form.code = letter.code
  form.has_attachments = letter.has_attachments
  form.preferred_pages = letter.preferred_pages ? String(letter.preferred_pages) : 'auto'
  form.user_id = String(letter.user_id)
}

function openEdit(letter: Letter): void {
  editing.value = letter
  errors.value = {}
  fillForm(letter)
  dialogOpen.value = true
}

function openDuplicate(letter: Letter): void {
  editing.value = null
  errors.value = {}
  fillForm(letter)
  // Without the change-author permission the new letter is authored by the
  // current user; keeping the source author would be rejected on save.
  if (!auth.hasPermission('letters.change-author')) {
    form.user_id = undefined
  }
  dialogOpen.value = true
}

const saveMutation = useMutation({
  mutationFn: async () => {
    const payload = {
      ...form,
      body: combinedBody(),
      preferred_pages: form.preferred_pages === 'auto' ? null : Number(form.preferred_pages),
      user_id: form.user_id ? Number(form.user_id) : undefined,
    }

    if (editing.value) {
      const { data } = await api.put<Single<Letter>>(`/api/v1/letters/${editing.value.id}`, payload)
      return data.data
    }
    const { data } = await api.post<Single<Letter>>('/api/v1/letters', payload)
    return data.data
  },
  onSuccess: () => {
    toast.success(editing.value ? 'تم تحديث الكتاب الصادر' : 'تم إنشاء الكتاب الصادر')
    dialogOpen.value = false
    void queryClient.invalidateQueries({ queryKey: ['letters'] })
  },
  onError: (error) => {
    errors.value = fieldErrors(error)
    if (Object.keys(errors.value).length === 0) toast.error(errorMessage(error))
  },
})

const deleting = ref<Letter | null>(null)
const deleteMutation = useMutation({
  mutationFn: async (letter: Letter) => {
    await api.delete(`/api/v1/letters/${letter.id}`)
  },
  onSuccess: () => {
    toast.success('تم حذف الكتاب الصادر')
    deleting.value = null
    void queryClient.invalidateQueries({ queryKey: ['letters'] })
  },
  onError: (error) => toast.error(errorMessage(error)),
})

</script>

<template>
  <div class="space-y-5">
    <PageHeader title="الكتب الصادرة" description="إنشاء الكتب الصادرة الرسمية وعرضها كصفحة ويب">
      <template #actions>
        <Button @click="openWizard">
          <Plus class="size-4" />
          كتاب صادر جديد
        </Button>
      </template>
    </PageHeader>

    <div class="flex flex-wrap gap-3">
      <div class="relative w-full max-w-28">
        <Input v-model="fileNumber" type="number" min="1" placeholder="رقم الملف" />
      </div>
      <div class="relative w-full max-w-sm flex-1">
        <Search class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input v-model="searchInput" placeholder="بحث في الموضوع أو الجسم…" class="ps-9" />
      </div>
    </div>

    <div v-if="isPending" class="space-y-2">
      <Skeleton v-for="i in 5" :key="i" class="h-12 w-full" />
    </div>
    <EmptyState v-else-if="isError" title="تعذّر تحميل الكتب الصادرة" message="تحقق من الاتصال بالخادم ثم حاول مرة أخرى." :retry="() => queryClient.invalidateQueries()" />
    <EmptyState v-else-if="items.length === 0" title="لا توجد كتب صادرة" message="لم يتم العثور على كتب صادرة مطابقة." />

    <template v-else>
    <div class="hidden rounded-lg border bg-card md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead class="text-center">رقم الملف</TableHead>
            <TableHead>الموضوع</TableHead>
            <TableHead>من</TableHead>
            <TableHead>إلى</TableHead>
            <TableHead v-if="auth.hasPermission('letters.change-author')">المنشئ</TableHead>
            <TableHead class="text-end">إجراءات</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="letter in items" :key="letter.id">
            <TableCell class="align-top pt-3 text-center">
              <span class="font-bold">{{ letter.id }}</span>
            </TableCell>
            <TableCell class="max-w-xs align-top pt-3">
              <p class="font-medium break-words whitespace-pre-line">{{ letter.subject }}</p>
            </TableCell>
            <TableCell class="align-top pt-3">{{ letter.sender }}</TableCell>
            <TableCell class="align-top pt-3">{{ letter.prefix }} / {{ letter.receiver }}</TableCell>
            <TableCell v-if="auth.hasPermission('letters.change-author')" class="align-top pt-3">{{ letter.creator ?? '—' }}</TableCell>
            <TableCell class="align-top">
              <div class="flex items-center justify-end gap-1">
                <Button variant="ghost" size="icon" title="معاينة" aria-label="معاينة" @click="openPreview(letter)">
                  <Eye class="size-4" />
                </Button>
                <Button
                  v-if="canDuplicate(letter)"
                  variant="ghost"
                  size="icon"
                  title="نسخ الكتاب الصادر"
                  aria-label="نسخ الكتاب الصادر"
                  @click="openDuplicate(letter)"
                >
                  <Copy class="size-4" />
                </Button>
                <Button v-if="canEdit(letter)" variant="ghost" size="icon" aria-label="تعديل" @click="openEdit(letter)">
                  <Pencil class="size-4" />
                </Button>
                <Button v-if="canDelete(letter)" variant="ghost" size="icon" aria-label="حذف" @click="deleting = letter">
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
        v-for="letter in items"
        :key="`mobile-${letter.id}`"
        class="rounded-lg border bg-card p-4 shadow-md"
      >
        <span class="inline-block rounded-md bg-muted px-2 py-0.5 text-xs font-bold">{{ letter.id }}</span>
        <p class="mt-1.5 break-words whitespace-pre-line font-medium">{{ letter.subject }}</p>

        <dl class="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm break-words">
          <div class="min-w-0">
            <dt class="text-xs text-muted-foreground">من</dt>
            <dd>{{ letter.sender }}</dd>
          </div>
          <div class="min-w-0">
            <dt class="text-xs text-muted-foreground">إلى</dt>
            <dd>{{ letter.prefix }} / {{ letter.receiver }}</dd>
          </div>
          <div v-if="auth.hasPermission('letters.change-author')" class="col-span-2 min-w-0">
            <dt class="text-xs text-muted-foreground">المنشئ</dt>
            <dd>{{ letter.creator ?? '—' }}</dd>
          </div>
        </dl>

        <div class="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t pt-3">
          <Button variant="outline" size="sm" aria-label="معاينة" @click="openPreview(letter)">
            <Eye class="size-4" />
            معاينة
          </Button>
          <Button
            v-if="canDuplicate(letter)"
            variant="outline"
            size="sm"
            aria-label="نسخ الكتاب الصادر"
            @click="openDuplicate(letter)"
          >
            <Copy class="size-4" />
            نسخ
          </Button>
          <Button v-if="canEdit(letter)" variant="outline" size="sm" aria-label="تعديل" @click="openEdit(letter)">
            <Pencil class="size-4" />
            تعديل
          </Button>
          <Button v-if="canDelete(letter)" variant="outline" size="sm" class="text-destructive" aria-label="حذف" @click="deleting = letter">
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
      finished-label="تم تحميل جميع الكتب الصادرة"
      @load-more="fetchNextPage()"
    />

    <Dialog v-model:open="dialogOpen" :title="editing ? 'تعديل كتاب صادر' : 'كتاب صادر جديد'" content-class="flex max-h-[92dvh] flex-col overflow-hidden w-[calc(100vw-2rem)] max-w-full">
      <div class="flex min-h-0 min-w-0 flex-1 flex-col space-y-4 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-4 lg:space-y-0">
      <form id="letter-form" class="flex min-h-0 min-w-0 flex-1 flex-col space-y-4" @submit.prevent="saveMutation.mutate()">
        <div class="min-h-0 flex-1 overflow-y-auto space-y-4 pr-1 letter-form-scroll">
        <div class="space-y-4 rounded-lg border-2 border-dashed border-gray-400 shadow-md p-4">
          <p class="font-medium">المستلم</p>
        <div class="grid gap-4 sm:grid-cols-[5rem_minmax(0,1fr)_5rem_auto]">
          <div class="space-y-2">
            <Label>اللقب</Label>
            <Input v-model="form.prefix" placeholder="اللقب" required />
          </div>
          <div class="space-y-2">
            <Label for="letter-receiver">إلى</Label>
            <Input id="letter-receiver" v-model="form.receiver" placeholder="الجهة المستلمة" class="w-full" required />
          </div>
          <div class="space-y-2">
            <Label>اللاحقة</Label>
            <Input v-model="form.suffix" placeholder="اللاحقة" required />
          </div>
          <div class="flex items-end">
            <Button type="button" variant="outline" size="icon" aria-label="بحث عن جهة" @click="partyPickerTarget = 'receiver'; partySearch = ''; partyPickerOpen = true">
              <Search class="size-4" />
            </Button>
          </div>
        </div>
        <label class="flex items-center gap-2 text-sm font-medium">
          <Switch v-model="showAttention" />
          إضافة عناية
        </label>
        <Transition
          enter-active-class="transition-all duration-200 ease-out"
          enter-from-class="opacity-0 -translate-y-2"
          enter-to-class="opacity-100 translate-y-0"
          leave-active-class="transition-all duration-150 ease-in"
          leave-from-class="opacity-100 translate-y-0"
          leave-to-class="opacity-0 -translate-y-2"
        >
          <div v-if="showAttention" class="grid gap-4 sm:grid-cols-[5rem_minmax(0,1fr)_5rem]">
          <div class="space-y-2">
            <Label>لقب عناية</Label>
            <Input v-model="form.attention_prefix" placeholder="لقب عناية" :required="showAttention" />
          </div>
          <div class="space-y-2">
            <Label for="letter-attention-to">عناية</Label>
            <Input id="letter-attention-to" v-model="form.attention_to" placeholder="الجهة" class="w-full" :required="showAttention" />
          </div>
          <div class="space-y-2">
            <Label>لاحقة عناية</Label>
            <Input v-model="form.attention_suffix" placeholder="لاحقة عناية" :required="showAttention" />
          </div>
        </div>
        </Transition>
        <FieldError :message="errors.sender?.[0] ?? errors.receiver?.[0] ?? errors.prefix?.[0]" />

        <div class="space-y-2">
          <Label for="letter-address">العنوان</Label>
          <Textarea id="letter-address" v-model="form.address" />
        </div>

        </div>

        <div class="space-y-2 rounded-lg border-2 border-dashed border-gray-400 shadow-md p-3">
          <Label for="letter-sender">من</Label>
          <div class="flex gap-2">
            <Input id="letter-sender" v-model="form.sender" placeholder="الجهة المرسلة" class="w-full" required />
            <Button type="button" variant="outline" size="icon" aria-label="بحث عن جهة" @click="partyPickerTarget = 'sender'; partySearch = ''; partyPickerOpen = true">
              <Search class="size-4" />
            </Button>
          </div>
        </div>
        

        <div class="space-y-2 rounded-lg border-2 border-dashed border-gray-400 shadow-md p-3">
          <Label for="letter-subject">الموضوع</Label>
          <Textarea id="letter-subject" v-model="form.subject" required />
          <FieldError :message="errors.subject?.[0]" />
        </div>

        <div class="space-y-3 rounded-lg border-2 border-dashed border-gray-400 shadow-md p-3">
          <Label>محتوى الكتاب الصادر</Label>
          <div
            v-for="(section, index) in bodySections"
            :key="section.id"
            data-body-section
            :data-section-type="section.type"
            class="space-y-2 rounded-lg border p-3"
          >
            <div class="flex items-center justify-between">
              <span class="text-sm font-medium text-muted-foreground">{{ sectionTypeLabels[section.type] }}</span>
              <Button
                v-if="bodySections.length > 1"
                type="button"
                variant="ghost"
                size="icon"
                class="size-7"
                aria-label="حذف القسم"
                @click="removeSection(index)"
              >
                <Trash2 class="size-4 text-destructive" />
              </Button>
            </div>
            <Textarea
              v-if="section.type === 'paragraph'"
              v-model="section.text"
              required
              placeholder="اكتب الفقرة…"
              :aria-label="sectionTypeLabels[section.type]"
            />
            <Textarea
              v-else-if="section.type === 'bullets' || section.type === 'ordered'"
              v-model="section.text"
              required
              placeholder="كل عنصر في سطر مستقل…"
              :aria-label="sectionTypeLabels[section.type]"
            />
            <div v-else class="space-y-2">
              <div v-for="(row, rowIndex) in section.rows" :key="rowIndex" class="flex gap-2">
                <Input
                  v-for="(_cell, cellIndex) in row"
                  :key="cellIndex"
                  v-model="section.rows[rowIndex]![cellIndex]"
                  :class="rowIndex === 0 ? 'min-w-0 bg-muted/60 font-medium' : 'min-w-0'"
                  :placeholder="rowIndex === 0 ? 'عنوان العمود' : 'خلية'"
                  :aria-label="`خلية صف ${rowIndex + 1} عمود ${cellIndex + 1}`"
                />
              </div>
              <div class="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" @click="addTableRow(section)">
                  <Plus class="size-4" />
                  إضافة صف
                </Button>
                <Button type="button" variant="outline" size="sm" @click="addTableColumn(section)">
                  <Plus class="size-4" />
                  إضافة عمود
                </Button>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <Button type="button" variant="outline" size="sm" @click="addSectionAfter(index, 'paragraph')">
                <Pilcrow class="size-4" />
                إضافة فقرة
              </Button>
              <Button type="button" variant="outline" size="sm" @click="addSectionAfter(index, 'bullets')">
                <List class="size-4" />
                إضافة قائمة نقطية
              </Button>
              <Button type="button" variant="outline" size="sm" @click="addSectionAfter(index, 'ordered')">
                <ListOrdered class="size-4" />
                إضافة قائمة مرقمة
              </Button>
              <Button type="button" variant="outline" size="sm" @click="addSectionAfter(index, 'table')">
                <Table2 class="size-4" />
                إضافة جدول
              </Button>
            </div>
          </div>
          <FieldError :message="errors.body?.[0]" />
        </div>

        <div class="space-y-2 rounded-lg border-2 border-dashed border-gray-400 shadow-md p-3">
          <Label for="letter-copy">نسخة لكل من</Label>
          <Textarea id="letter-copy" v-model="form.copyTo" required />
          <FieldError :message="errors.copyTo?.[0]" />
        </div>

        <div class="flex flex-wrap gap-x-5 gap-y-3">
            <label class="flex items-center gap-2 text-sm font-medium">
              <Switch :model-value="form.internal" @update:model-value="(v) => { form.internal = v }" />
              مذكرة داخلية
            </label>
            <label class="flex items-center gap-2 text-sm font-medium">
              <Switch v-model="form.official" />
              بالطريق الرسمي
            </label>
            <label class="flex items-center gap-2 text-sm font-medium">
              <Switch v-model="form.code" />
              كود ترميز القطاع
            </label>
            <label class="flex items-center gap-2 text-sm font-medium">
              <Switch v-model="form.has_attachments" />
              يوجد مرفقات
            </label>
          </div>
        </div>
      </form>
      <aside class="hidden min-h-0 min-w-0 lg:flex">
        <div class="flex min-h-0 flex-1 flex-col space-y-2">
          <p class="text-sm font-medium text-muted-foreground">معاينة سريعة (داخلي)</p>
          <div class="min-h-0 flex-1 overflow-y-auto rounded-md border bg-muted/40 p-2">
            <LetterQuickPreview :letter="previewLetter" />
          </div>
        </div>
      </aside>
      </div>
      <template #footer>
        <div class="flex flex-wrap items-stretch gap-2">
          <div class="flex min-w-0 basis-full flex-wrap items-center gap-x-2 gap-y-2 sm:basis-auto">
            <Label for="letter-pages" class="shrink-0">عدد الصفحات</Label>
            <Select
              id="letter-pages"
              v-model="form.preferred_pages"
              class="w-36 shrink-0 sm:w-44"
              :options="[
                { value: 'auto', label: 'تلقائي' },
                ...Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })),
              ]"
            />
            <FieldError :message="errors.preferred_pages?.[0]" />
            <div v-if="editing && auth.hasPermission('letters.change-author')" class="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-auto">
              <Label for="letter-author" class="shrink-0">منشئ</Label>
              <div class="min-w-0 flex-1 sm:w-44 sm:flex-none">
                <UserSelect id="letter-author" v-model="form.user_id" placeholder="اختر المنشئ" />
              </div>
            </div>
          </div>
          <div class="flex basis-full items-center gap-2 sm:basis-auto">
            <Button type="button" variant="outline" @click="dialogOpen = false" class="w-full sm:w-auto">إلغاء</Button>
          <Button type="submit" form="letter-form" :disabled="saveMutation.isPending.value" class="w-full sm:w-auto">
            {{ editing ? 'حفظ الكتاب الصادر' : 'إنشاء الكتاب الصادر' }}
          </Button>
        </div>
        </div>
      </template>
    </Dialog>

    <Dialog v-model:open="partyPickerOpen" :title="partyPickerTarget === 'sender' ? 'الجهات (المرسل)' : 'الجهات (المستلم)'" description="اختر جهة (لها اسم في الكتاب)">
      <div class="space-y-3">
        <Input v-model="partySearch" placeholder="بحث…" />
        <div class="max-h-64 space-y-1 overflow-auto">
          <button
            v-for="party in filteredParties"
            :key="party.id"
            type="button"
            class="block w-full rounded-md px-3 py-2 text-start text-sm hover:bg-accent"
            @click="selectParty(party); partyPickerOpen = false"
          >
            <span>{{ (party.letters?.name ?? party.letters?.receiver ?? Object.values(party.letters ?? {})[0]) }}</span>
          </button>
          <p v-if="filteredParties.length === 0" class="text-sm text-muted-foreground">لا توجد نتائج</p>
        </div>
      </div>
    </Dialog>

    <ConfirmDialog
      :open="deleting !== null"
      title="حذف الكتاب الصادر"
      message="سيتم حذف الكتاب الصادر نهائياً. هل أنت متأكد؟"
      confirm-label="حذف"
      destructive
      :loading="deleteMutation.isPending.value"
      @update:open="(value) => { if (!value) deleting = null }"
      @confirm="deleting && deleteMutation.mutate(deleting)"
    />
  </div>
</template>

<style scoped>
.letter-form-scroll {
  scrollbar-gutter: stable;
}
.letter-form-scroll::-webkit-scrollbar {
  width: 16px;
}
.letter-form-scroll::-webkit-scrollbar-track {
  background: #e2e8f0;
  border-radius: 8px;
}
.letter-form-scroll::-webkit-scrollbar-thumb {
  background: #64748b;
  border-radius: 8px;
  border: 3px solid #e2e8f0;
}
.letter-form-scroll::-webkit-scrollbar-thumb:hover {
  background: #475569;
}
</style>
