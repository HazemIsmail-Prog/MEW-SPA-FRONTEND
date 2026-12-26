<script setup lang="ts">
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Copy, LogIn, Pencil, Plus, ScrollText, Search, ShieldCheck, Trash2 } from 'lucide-vue-next'
import { computed, reactive, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FieldError from '@/components/common/FieldError.vue'
import MultiSelect from '@/components/common/MultiSelect.vue'
import PermissionsPicker from '@/components/common/PermissionsPicker.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import InfiniteScrollSentinel from '@/components/common/InfiniteScrollSentinel.vue'
import Badge from '@/components/ui/badge/Badge.vue'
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
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import { debounce } from '@/lib/utils'
import { useProjectOptions, usePartyOptions } from '@/queries/options'
import type { Paginated, Single, User } from '@/types/api'

const queryClient = useQueryClient()
const auth = useAuthStore()
const searchInput = ref('')
const search = ref('')

watch(
  searchInput,
  debounce(() => {
    search.value = searchInput.value
  }, 400),
)

const { data, isPending, isError, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
  queryKey: ['users', search],
  queryFn: async ({ pageParam = 1 }) => {
    const { data } = await api.get<Paginated<User>>('/api/v1/users', {
      params: { search: search.value || undefined, page: pageParam, per_page: 10 },
    })
    return data
  },
  initialPageParam: 1,
  getNextPageParam: (lastPage) =>
    lastPage.meta.current_page < lastPage.meta.last_page ? lastPage.meta.current_page + 1 : undefined,
})

const items = computed(() => data.value?.pages.flatMap((page) => page.data) ?? [])

const projectOptions = useProjectOptions()
const partyOptions = usePartyOptions()

interface PermissionOption {
  id: number
  name: string
  label: string
  group: string
}

const permissionOptions = useQuery({
  queryKey: ['options', 'permissions'],
  queryFn: async () => {
    const { data } = await api.get<Single<PermissionOption[]>>('/api/v1/options/permissions')
    return data.data
  },
})

const permissionsOpen = ref(false)
const projectsOpen = ref(false)
const managingUser = ref<User | null>(null)
const draftPermissionIds = ref<number[]>([])
const draftProjectIds = ref<number[]>([])
const cloneSourceId = ref<string | undefined>()
const projectCloneSourceId = ref<string | undefined>()

const cloneUsersQuery = useQuery({
  queryKey: ['permission-clone-users'],
  enabled: computed(() => permissionsOpen.value || projectsOpen.value),
  queryFn: async () => {
    const users: User[] = []
    let page = 1
    let lastPage = 1

    do {
      const { data } = await api.get<Paginated<User>>('/api/v1/users', {
        params: { page, per_page: 100 },
      })
      users.push(...data.data)
      lastPage = data.meta.last_page
      page++
    } while (page <= lastPage)

    return users
  },
})

const cloneUserOptions = computed(() =>
  (cloneUsersQuery.data.value ?? [])
    .filter((user) => user.id !== managingUser.value?.id)
    .map((user) => ({
      value: String(user.id),
      label: `${user.name} — ${user.permission_ids?.length ?? 0} صلاحية`,
    })),
)

const selectedCloneUser = computed(
  () =>
    (cloneUsersQuery.data.value ?? []).find(
      (user) => String(user.id) === cloneSourceId.value,
    ) ?? null,
)

function clonePermissions(): void {
  const source = selectedCloneUser.value
  if (!source) return
  draftPermissionIds.value = [...(source.permission_ids ?? [])]
  toast.success(`تم نسخ صلاحيات ${source.name}`)
}

function openPermissionsModal(user: User): void {
  managingUser.value = user
  draftPermissionIds.value = [...(user.permission_ids ?? [])]
  cloneSourceId.value = undefined
  permissionsOpen.value = true
}

const savePermissionsMutation = useMutation({
  mutationFn: async () => {
    const { data } = await api.put<Single<User>>(
      `/api/v1/users/${managingUser.value!.id}/permissions`,
      { permissions: draftPermissionIds.value },
    )
    return data.data
  },
  onSuccess: () => {
    toast.success('تم حفظ الصلاحيات')
    permissionsOpen.value = false
    void queryClient.invalidateQueries({ queryKey: ['users'] })
  },
  onError: (error) => toast.error(errorMessage(error)),
})

const projectCloneUserOptions = computed(() =>
  (cloneUsersQuery.data.value ?? [])
    .filter((user) => user.id !== managingUser.value?.id)
    .map((user) => ({
      value: String(user.id),
      label: `${user.name} — ${user.project_ids?.length ?? 0} مشروع`,
    })),
)

const selectedProjectCloneUser = computed(
  () =>
    (cloneUsersQuery.data.value ?? []).find(
      (user) => String(user.id) === projectCloneSourceId.value,
    ) ?? null,
)

function cloneProjects(): void {
  const source = selectedProjectCloneUser.value
  if (!source) return
  draftProjectIds.value = [...(source.project_ids ?? [])]
  toast.success(`تم نسخ مشاريع ${source.name}`)
}

function openProjectsModal(user: User): void {
  managingUser.value = user
  draftProjectIds.value = [...user.project_ids]
  projectCloneSourceId.value = undefined
  projectsOpen.value = true
}

const saveProjectsMutation = useMutation({
  mutationFn: async () => {
    const { data } = await api.put<Single<User>>(
      `/api/v1/users/${managingUser.value!.id}/projects`,
      { project_ids: draftProjectIds.value },
    )
    return data.data
  },
  onSuccess: () => {
    toast.success('تم حفظ المشاريع')
    projectsOpen.value = false
    void queryClient.invalidateQueries({ queryKey: ['users'] })
  },
  onError: (error) => toast.error(errorMessage(error)),
})

const partyNameById = computed(() => {
  const map = new Map<number, string>()
  for (const option of partyOptions.data.value ?? []) map.set(option.id, option.name)
  return map
})

const dialogOpen = ref(false)
const editing = ref<User | null>(null)
const errors = ref<Record<string, string[]>>({})
const form = reactive({
  name: '',
  username: '',
  email: '',
  password: '',
  party_ids: [] as number[],
  is_active: true,
})

function resetForm(): void {
  form.name = ''
  form.username = ''
  form.email = ''
  form.password = ''
  form.party_ids = []
  form.is_active = true
}

function openCreate(): void {
  editing.value = null
  errors.value = {}
  resetForm()
  dialogOpen.value = true
}

function openEdit(user: User): void {
  editing.value = user
  errors.value = {}
  form.name = user.name
  form.username = user.username
  form.email = user.email ?? ''
  form.password = ''
  form.party_ids = user.party_ids?.length ? [...user.party_ids] : (user.party_id ? [user.party_id] : [])
  form.is_active = user.is_active
  dialogOpen.value = true
}

function payload() {
  const base: Record<string, unknown> = {
    name: form.name,
    username: form.username,
    email: form.email,
    party_ids: form.party_ids,
    is_active: form.is_active,
  }
  if (!editing.value || form.password) {
    base.password = form.password
  }
  return base
}

const saveMutation = useMutation({
  mutationFn: async () => {
    if (editing.value) {
      const { data } = await api.put<Single<User>>(`/api/v1/users/${editing.value.id}`, payload())
      return data.data
    }
    const { data } = await api.post<Single<User>>('/api/v1/users', payload())
    return data.data
  },
  onSuccess: () => {
    toast.success(editing.value ? 'تم تحديث المستخدم' : 'تم إنشاء المستخدم')
    dialogOpen.value = false
    void queryClient.invalidateQueries({ queryKey: ['users'] })
    void queryClient.invalidateQueries({ queryKey: ['options', 'users'] })
  },
  onError: (error) => {
    errors.value = fieldErrors(error)
    if (Object.keys(errors.value).length === 0) toast.error(errorMessage(error))
  },
})

const toggleMutation = useMutation({
  mutationFn: async (user: User) => {
    await api.put(`/api/v1/users/${user.id}/toggle-active`, { is_active: !user.is_active })
  },
  onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['users'] }),
  onError: (error) => toast.error(errorMessage(error)),
})

const impersonatingId = ref<number | null>(null)

async function startImpersonation(user: User): Promise<void> {
  if (impersonatingId.value !== null) return
  impersonatingId.value = user.id

  try {
    await auth.impersonate(user.id)
    queryClient.clear()
    toast.success(`تم تسجيل الدخول باسم ${user.name}`)
  } catch (error) {
    toast.error(errorMessage(error))
  } finally {
    impersonatingId.value = null
  }
}

const deleting = ref<User | null>(null)
const deleteMutation = useMutation({
  mutationFn: async (user: User) => {
    await api.delete(`/api/v1/users/${user.id}`)
  },
  onSuccess: () => {
    toast.success('تم حذف المستخدم')
    deleting.value = null
    void queryClient.invalidateQueries({ queryKey: ['users'] })
    void queryClient.invalidateQueries({ queryKey: ['options', 'users'] })
  },
  onError: (error) => toast.error(errorMessage(error)),
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader title="المستخدمون" description="حسابات النظام وصلاحياتها (للمشرف العام)">
      <template #actions>
        <Button @click="openCreate">
          <Plus class="size-4" />
          مستخدم جديد
        </Button>
      </template>
    </PageHeader>

    <div class="relative max-w-sm">
      <Search class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input v-model="searchInput" placeholder="بحث بالاسم…" class="ps-9" />
    </div>

    <div v-if="isPending" class="space-y-2">
      <Skeleton v-for="i in 5" :key="i" class="h-12 w-full" />
    </div>
    <EmptyState v-else-if="isError" title="تعذّر تحميل المستخدمين" message="تحقق من الاتصال بالخادم ثم حاول مرة أخرى." :retry="() => queryClient.invalidateQueries()" />
    <EmptyState v-else-if="items.length === 0" title="لا يوجد مستخدمون" message="لم يتم العثور على مستخدمين مطابقين." />

    <template v-else>
    <div class="hidden rounded-lg border bg-card md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>المستخدم</TableHead>
            <TableHead>اسم المستخدم</TableHead>
            <TableHead>الصلاحيات</TableHead>
            <TableHead>الجهة</TableHead>
            <TableHead>الحالة</TableHead>
            <TableHead class="text-end">إجراءات</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="user in items" :key="user.id">
            <TableCell>
              <p class="font-medium">{{ user.name }}</p>
              <p class="text-xs text-muted-foreground" dir="ltr">{{ user.email ?? '' }}</p>
            </TableCell>
            <TableCell dir="ltr" class="text-left">{{ user.username }}</TableCell>
            <TableCell>
              <Badge variant="secondary">{{ user.permissions?.length ?? 0 }} صلاحية</Badge>
            </TableCell>
            <TableCell>{{ user.party_id ? partyNameById.get(user.party_id) ?? '—' : '—' }}</TableCell>
            <TableCell>
              <div class="flex items-center gap-2">
                <Switch
                  :model-value="user.is_active"
                  :disabled="toggleMutation.isPending.value"
                  @update:model-value="toggleMutation.mutate(user)"
                />
              </div>
            </TableCell>
            <TableCell>
              <div class="flex items-center justify-end gap-1">
                <Button
                  v-if="auth.hasPermission('users.impersonate') && user.id !== auth.user?.id && user.is_active"
                  variant="ghost"
                  size="icon"
                  :title="`تسجيل الدخول كـ ${user.name}`"
                  :aria-label="`تسجيل الدخول باسم ${user.name}`"
                  :disabled="impersonatingId === user.id"
                  @click="startImpersonation(user)"
                >
                  <LogIn class="size-4" />
                </Button>
                <Button
                  v-if="auth.hasPermission('users.update')"
                  variant="ghost"
                  size="icon"
                  :title="`إدارة مشاريع ${user.name}`"
                  :aria-label="`إدارة مشاريع ${user.name}`"
                  @click="openProjectsModal(user)"
                >
                  <ScrollText class="size-4" />
                </Button>
                <Button
                  v-if="auth.hasPermission('users.permissions')"
                  variant="ghost"
                  size="icon"
                  :title="`إدارة صلاحيات ${user.name}`"
                  :aria-label="`إدارة صلاحيات ${user.name}`"
                  @click="openPermissionsModal(user)"
                >
                  <ShieldCheck class="size-4" />
                </Button>
                <Button variant="ghost" size="icon" aria-label="تعديل" @click="openEdit(user)">
                  <Pencil class="size-4" />
                </Button>
                <Button variant="ghost" size="icon" aria-label="حذف" @click="deleting = user">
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
        v-for="user in items"
        :key="`mobile-${user.id}`"
        class="rounded-lg border bg-card p-4 shadow-sm"
      >
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="min-w-0 flex-1 basis-48">
            <p class="break-words font-medium">{{ user.name }}</p>
            <p v-if="user.email" class="break-all text-xs text-muted-foreground"><bdi>{{ user.email }}</bdi></p>
          </div>
          <Switch
            :model-value="user.is_active"
            :disabled="toggleMutation.isPending.value"
            @update:model-value="toggleMutation.mutate(user)"
            class="shrink-0"
          />
        </div>

        <dl class="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm break-words">
          <div class="min-w-0">
            <dt class="text-xs text-muted-foreground">اسم المستخدم</dt>
            <dd class="mt-1"><bdi>{{ user.username }}</bdi></dd>
          </div>
          <div class="col-span-2 min-w-0">
            <dt class="text-xs text-muted-foreground">الجهات</dt>
            <dd class="mt-1 flex flex-wrap gap-1.5">
              <template v-if="user.parties?.length">
                <Badge
                  v-for="party in user.parties"
                  :key="party.id"
                  variant="outline"
                  class="max-w-full whitespace-normal break-words text-start"
                >
                  {{ party.name }}
                </Badge>
              </template>
              <span v-else-if="user.party_id">{{ partyNameById.get(user.party_id) ?? '—' }}</span>
              <span v-else>—</span>
            </dd>
          </div>
        </dl>

        <div class="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t pt-3">
          <Button
            v-if="auth.hasPermission('users.impersonate') && user.id !== auth.user?.id && user.is_active"
            variant="outline"
            size="sm"
            :title="`تسجيل الدخول كـ ${user.name}`"
            :aria-label="`تسجيل الدخول باسم ${user.name}`"
            :disabled="impersonatingId === user.id"
            @click="startImpersonation(user)"
          >
            <LogIn class="size-4" />
            دخول
          </Button>
          <Button
            v-if="auth.hasPermission('users.update')"
            variant="outline"
            size="sm"
            :title="`إدارة مشاريع ${user.name}`"
            :aria-label="`إدارة مشاريع ${user.name}`"
            @click="openProjectsModal(user)"
          >
            <ScrollText class="size-4" />
            المشاريع
          </Button>
          <Button
            v-if="auth.hasPermission('users.permissions')"
            variant="outline"
            size="sm"
            :title="`إدارة صلاحيات ${user.name}`"
            :aria-label="`إدارة صلاحيات ${user.name}`"
            @click="openPermissionsModal(user)"
          >
            <ShieldCheck class="size-4" />
            الصلاحيات
          </Button>
          <Button variant="outline" size="sm" aria-label="تعديل" @click="openEdit(user)">
            <Pencil class="size-4" />
            تعديل
          </Button>
          <Button variant="outline" size="sm" class="text-destructive" aria-label="حذف" @click="deleting = user">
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
      finished-label="تم تحميل جميع المستخدمين"
      @load-more="fetchNextPage()"
    />

    <Dialog v-model:open="dialogOpen" :title="editing ? 'تعديل مستخدم' : 'مستخدم جديد'" content-class="max-w-2xl">
      <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="saveMutation.mutate()">
        <div class="space-y-2">
          <Label for="user-name">الاسم</Label>
          <Input id="user-name" v-model="form.name" />
          <FieldError :message="errors.name?.[0]" />
        </div>
        <div class="space-y-2">
          <Label for="user-username">اسم المستخدم</Label>
          <Input id="user-username" v-model="form.username" dir="ltr" class="text-left" />
          <FieldError :message="errors.username?.[0]" />
        </div>
        <div class="space-y-2">
          <Label for="user-email">البريد الإلكتروني</Label>
          <Input id="user-email" v-model="form.email" type="email" dir="ltr" class="text-left" />
          <FieldError :message="errors.email?.[0]" />
        </div>
        <div class="space-y-2">
          <Label for="user-password">{{ editing ? 'كلمة المرور (اتركها فارغة للإبقاء)' : 'كلمة المرور' }}</Label>
          <Input id="user-password" v-model="form.password" type="password" autocomplete="new-password" />
          <FieldError :message="errors.password?.[0]" />
        </div>
        <div class="space-y-2">
          <Label>الجهات</Label>
          <MultiSelect
            v-model="form.party_ids"
            :options="(partyOptions.data.value ?? []).map((o) => ({ id: o.id, label: o.name }))"
            placeholder="اختر الجهات…"
          />
          <FieldError :message="errors.party_ids?.[0]" />
        </div>
        <label class="flex items-center gap-3 text-sm font-medium sm:col-span-2">
          <Switch v-model="form.is_active" />
          الحساب مفعّل
        </label>
        <div class="flex items-center justify-end gap-2 pt-2 sm:col-span-2">
          <Button type="button" variant="outline" @click="dialogOpen = false">إلغاء</Button>
          <Button type="submit" :disabled="saveMutation.isPending.value">
            {{ editing ? 'حفظ التعديلات' : 'إنشاء' }}
          </Button>
        </div>
      </form>
    </Dialog>

    <Dialog
      v-model:open="permissionsOpen"
      :title="managingUser ? `صلاحيات ${managingUser.name}` : 'إدارة الصلاحيات'"
      content-class="max-w-3xl"
    >
      <div class="space-y-4">
        <div class="space-y-2 rounded-md border border-dashed p-3">
          <Label for="permission-clone-source">نسخ صلاحيات من مستخدم آخر</Label>
          <div class="flex flex-wrap items-center gap-2">
            <Select
              id="permission-clone-source"
              v-model="cloneSourceId"
              class="max-w-sm"
              :placeholder="cloneUsersQuery.isPending.value ? 'جارٍ تحميل المستخدمين…' : 'اختر مستخدماً…'"
              :disabled="cloneUsersQuery.isPending.value"
              :options="cloneUserOptions"
            />
            <Button
              type="button"
              variant="outline"
              :disabled="!selectedCloneUser"
              @click="clonePermissions"
            >
              <Copy class="size-4" />
              نسخ الصلاحيات
            </Button>
          </div>
          <p class="text-xs text-muted-foreground">
            تُستبدل الصلاحيات المحددة أدناه بصلاحيات المستخدم المختار، وتُحفظ بعد الضغط على حفظ الصلاحيات.
          </p>
        </div>

        <PermissionsPicker v-model="draftPermissionIds" :options="permissionOptions.data.value ?? []" />
        <div class="flex items-center justify-end gap-2">
          <Button type="button" variant="outline" @click="permissionsOpen = false">إلغاء</Button>
          <Button
            type="button"
            :disabled="savePermissionsMutation.isPending.value || !managingUser"
            @click="savePermissionsMutation.mutate()"
          >
            حفظ الصلاحيات
          </Button>
        </div>
      </div>
    </Dialog>

    <Dialog
      v-model:open="projectsOpen"
      :title="managingUser ? `مشاريع ${managingUser.name}` : 'إدارة المشاريع'"
      content-class="max-w-2xl"
    >
      <div class="space-y-4">
        <div class="space-y-2 rounded-md border border-dashed p-3">
          <Label for="project-clone-source">نسخ مشاريع من مستخدم آخر</Label>
          <div class="flex flex-wrap items-center gap-2">
            <Select
              id="project-clone-source"
              v-model="projectCloneSourceId"
              class="max-w-sm"
              :placeholder="cloneUsersQuery.isPending.value ? 'جارٍ تحميل المستخدمين…' : 'اختر مستخدماً…'"
              :disabled="cloneUsersQuery.isPending.value"
              :options="projectCloneUserOptions"
            />
            <Button
              type="button"
              variant="outline"
              :disabled="!selectedProjectCloneUser"
              @click="cloneProjects"
            >
              <Copy class="size-4" />
              نسخ المشاريع
            </Button>
          </div>
          <p class="text-xs text-muted-foreground">
            تُستبدل المشاريع المحددة أدناه بمشاريع المستخدم المختار، وتُحفظ بعد الضغط على حفظ المشاريع.
          </p>
        </div>

        <MultiSelect
          v-model="draftProjectIds"
          :options="(projectOptions.data.value ?? []).map((o) => ({ id: o.id, label: o.name }))"
          placeholder="اختر المشاريع…"
        />
        <FieldError :message="errors.project_ids?.[0]" />
        <div class="flex items-center justify-end gap-2">
          <Button type="button" variant="outline" @click="projectsOpen = false">إلغاء</Button>
          <Button
            type="button"
            :disabled="saveProjectsMutation.isPending.value || !managingUser"
            @click="saveProjectsMutation.mutate()"
          >
            حفظ المشاريع
          </Button>
        </div>
      </div>
    </Dialog>

    <ConfirmDialog
      :open="deleting !== null"
      title="حذف المستخدم"
      :message="`سيتم حذف المستخدم «${deleting?.name ?? ''}» نهائياً. هل أنت متأكد؟`"
      confirm-label="حذف"
      destructive
      :loading="deleteMutation.isPending.value"
      @update:open="(value) => { if (!value) deleting = null }"
      @confirm="deleting && deleteMutation.mutate(deleting)"
    />
  </div>
</template>
