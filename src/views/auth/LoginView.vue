<script setup lang="ts">
import { Loader2, Lock, ScrollText, User } from 'lucide-vue-next'
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import FieldError from '@/components/common/FieldError.vue'
import Button from '@/components/ui/button/Button.vue'
import Card from '@/components/ui/card/Card.vue'
import Input from '@/components/ui/input/Input.vue'
import Label from '@/components/ui/label/Label.vue'
import { errorMessage, fieldErrors } from '@/lib/api'
import { APP_NAME } from '@/lib/app'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()

const form = reactive({
  username: '',
  password: '',
  remember: false,
})

const errors = ref<Record<string, string[]>>({})
const loading = ref(false)

async function submit(): Promise<void> {
  errors.value = {}
  loading.value = true
  try {
    await auth.login(form.username, form.password, form.remember)
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : undefined
    await router.push(redirect ?? { name: 'correspondences' })
  } catch (error) {
    errors.value = fieldErrors(error)
    toast.error(errorMessage(error, 'بيانات الدخول غير صحيحة'))
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center bg-gradient-to-b from-primary/15 via-background to-background p-4">
    <Card class="w-full max-w-md">
      <template #header>
        <div class="flex flex-col items-center gap-3 text-center">
          <div class="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow">
            <ScrollText class="size-7" />
          </div>
          <div>
            <h1 class="text-xl font-bold">تسجيل الدخول</h1>
            <p class="text-sm text-muted-foreground">{{ APP_NAME }}</p>
          </div>
        </div>
      </template>

      <form class="space-y-4" @submit.prevent="submit">
        <div class="space-y-2">
          <Label for="username">اسم المستخدم</Label>
          <div class="relative">
            <User class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="username" v-model="form.username" autocomplete="username" placeholder="اسم المستخدم" class="ps-9" />
          </div>
          <FieldError :message="errors.username?.[0]" />
        </div>

        <div class="space-y-2">
          <Label for="password">كلمة المرور</Label>
          <div class="relative">
            <Lock class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="password"
              v-model="form.password"
              type="password"
              autocomplete="current-password"
              placeholder="كلمة المرور"
              class="ps-9"
            />
          </div>
          <FieldError :message="errors.password?.[0]" />
        </div>

        <div class="flex items-center pt-1">
          <label class="flex cursor-pointer items-center gap-2 text-sm">
            <input v-model="form.remember" type="checkbox" class="size-4 accent-primary" />
            تذكّرني
          </label>
        </div>

        <Button type="submit" class="w-full" size="lg" :disabled="loading">
          <Loader2 v-if="loading" class="size-4 animate-spin" />
          دخول
        </Button>
      </form>
    </Card>
  </div>
</template>
