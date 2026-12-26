<script setup lang="ts">
import { Loader2 } from 'lucide-vue-next'
import { reactive, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import FieldError from '@/components/common/FieldError.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import Badge from '@/components/ui/badge/Badge.vue'
import Button from '@/components/ui/button/Button.vue'
import Card from '@/components/ui/card/Card.vue'
import Input from '@/components/ui/input/Input.vue'
import Label from '@/components/ui/label/Label.vue'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import type { Single, User } from '@/types/api'

const auth = useAuthStore()

const profileForm = reactive({ name: '', email: '' })
const profileErrors = ref<Record<string, string[]>>({})
const savingProfile = ref(false)

const passwordForm = reactive({ current_password: '', password: '', password_confirmation: '' })
const passwordErrors = ref<Record<string, string[]>>({})
const savingPassword = ref(false)

watch(
  () => auth.user,
  (user) => {
    if (user) {
      profileForm.name = user.name
      profileForm.email = user.email ?? ''
    }
  },
  { immediate: true },
)

async function saveProfile(): Promise<void> {
  profileErrors.value = {}
  savingProfile.value = true
  try {
    const { data } = await api.patch<Single<User>>('/api/v1/auth/me', { ...profileForm })
    auth.user = data.data
    toast.success('تم تحديث البيانات بنجاح')
  } catch (error) {
    profileErrors.value = fieldErrors(error)
    if (Object.keys(profileErrors.value).length === 0) toast.error(errorMessage(error))
  } finally {
    savingProfile.value = false
  }
}

async function savePassword(): Promise<void> {
  passwordErrors.value = {}
  savingPassword.value = true
  try {
    await api.put('/api/v1/auth/password', { ...passwordForm })
    passwordForm.current_password = ''
    passwordForm.password = ''
    passwordForm.password_confirmation = ''
    toast.success('تم تحديث كلمة المرور بنجاح')
  } catch (error) {
    passwordErrors.value = fieldErrors(error)
    if (Object.keys(passwordErrors.value).length === 0) toast.error(errorMessage(error))
  } finally {
    savingPassword.value = false
  }
}
</script>

<template>
  <div class="space-y-6">
    <PageHeader title="الملف الشخصي" description="بيانات حسابك وكلمة المرور" />

    <div class="grid gap-6 lg:grid-cols-2">
      <Card>
        <template #header>
          <h2 class="font-semibold">بيانات الحساب</h2>
          <div class="flex flex-wrap items-center gap-2 pt-1 text-sm text-muted-foreground">
            <span>
              اسم المستخدم:
              <span class="font-medium text-foreground" dir="ltr">{{ auth.user?.username }}</span>
            </span>
            <Badge variant="secondary">{{ auth.user?.permissions?.length ?? 0 }} صلاحية</Badge>
          </div>
        </template>
        <form class="space-y-4" @submit.prevent="saveProfile">
          <div class="space-y-2">
            <Label for="name">الاسم</Label>
            <Input id="name" v-model="profileForm.name" autocomplete="name" />
            <FieldError :message="profileErrors.name?.[0]" />
          </div>
          <div class="space-y-2">
            <Label for="email">البريد الإلكتروني</Label>
            <Input id="email" v-model="profileForm.email" type="email" autocomplete="email" dir="ltr" class="text-left" />
            <FieldError :message="profileErrors.email?.[0]" />
          </div>
          <Button type="submit" :disabled="savingProfile">
            <Loader2 v-if="savingProfile" class="size-4 animate-spin" />
            حفظ البيانات
          </Button>
        </form>
      </Card>

      <Card>
        <template #header>
          <h2 class="font-semibold">تغيير كلمة المرور</h2>
        </template>
        <form class="space-y-4" @submit.prevent="savePassword">
          <div class="space-y-2">
            <Label for="current_password">كلمة المرور الحالية</Label>
            <Input id="current_password" v-model="passwordForm.current_password" type="password" autocomplete="current-password" />
            <FieldError :message="passwordErrors.current_password?.[0]" />
          </div>
          <div class="space-y-2">
            <Label for="new_password">كلمة المرور الجديدة</Label>
            <Input id="new_password" v-model="passwordForm.password" type="password" autocomplete="new-password" />
            <FieldError :message="passwordErrors.password?.[0]" />
          </div>
          <div class="space-y-2">
            <Label for="password_confirmation">تأكيد كلمة المرور الجديدة</Label>
            <Input
              id="password_confirmation"
              v-model="passwordForm.password_confirmation"
              type="password"
              autocomplete="new-password"
            />
          </div>
          <Button type="submit" :disabled="savingPassword">
            <Loader2 v-if="savingPassword" class="size-4 animate-spin" />
            تحديث كلمة المرور
          </Button>
        </form>
      </Card>
    </div>
  </div>
</template>
