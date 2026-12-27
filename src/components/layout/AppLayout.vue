<script setup lang="ts">
/// <reference types="vite-plugin-pwa/vue" />
import {
  Building2,
  CalendarDays,
  Check,
  CalendarOff,
  ChevronDown,
  ClipboardList,
  FileText,
  ListChecks,
  ListTree,
  LogOut,
  Mail,
  Menu,
  Moon,
  Quote,
  RefreshCw,
  ScrollText,
  Sun,
  Tag,
  User,
  Users,
} from 'lucide-vue-next'
import { useQueryClient } from '@tanstack/vue-query'
import { computed, onMounted, ref, type Component } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import DropdownMenu from '@/components/ui/dropdown-menu/DropdownMenu.vue'
import DropdownMenuContent from '@/components/ui/dropdown-menu/DropdownMenuContent.vue'
import DropdownMenuItem from '@/components/ui/dropdown-menu/DropdownMenuItem.vue'
import DropdownMenuLabel from '@/components/ui/dropdown-menu/DropdownMenuLabel.vue'
import DropdownMenuSeparator from '@/components/ui/dropdown-menu/DropdownMenuSeparator.vue'
import DropdownMenuTrigger from '@/components/ui/dropdown-menu/DropdownMenuTrigger.vue'
import SnippetPicker from '@/components/snippets/SnippetPicker.vue'
import Button from '@/components/ui/button/Button.vue'
import { errorMessage } from '@/lib/api'
import { APP_SHORT_NAME, APP_TITLE } from '@/lib/app'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'
import { useRegisterSW } from 'virtual:pwa-register/vue'

interface NavItem {
  name: string
  label: string
  icon: Component
  permission?: string
}

const navItems: NavItem[] = [
  { name: 'correspondences', label: 'المراسلات', icon: FileText, permission: 'correspondences.view' },
  { name: 'correspondence-thread', label: 'سلسلة المراسلات', icon: ListTree, permission: 'correspondences.view' },
  { name: 'follow-ups', label: 'المتابعة', icon: ListChecks, permission: 'correspondences.view' },
  { name: 'letters', label: 'الكتب الصادرة', icon: Mail, permission: 'letters.view' },
  { name: 'snippets', label: 'النصوص الجاهزة', icon: Quote, permission: 'snippets.view' },
  { name: 'reports', label: 'تقارير المشاريع', icon: ClipboardList, permission: 'reports.view' },
  { name: 'projects', label: 'المشاريع', icon: ScrollText, permission: 'projects.view' },
  { name: 'parties', label: 'الجهات', icon: Building2, permission: 'parties.view' },
  { name: 'tags', label: 'التصنيفات', icon: Tag, permission: 'tags.view' },
  { name: 'users', label: 'المستخدمون', icon: Users, permission: 'users.view' },
  { name: 'meetings', label: 'الاجتماعات', icon: CalendarDays, permission: 'meetings.view' },
  { name: 'vacations', label: 'الإجازات', icon: CalendarOff, permission: 'vacations.view' },
  { name: 'queue', label: 'عامل الطابور', icon: RefreshCw, permission: 'queue.restart' },
]

const auth = useAuthStore()

const { needRefresh, updateServiceWorker } = useRegisterSW({
  onRegistered() {},
  onRegisterError() {},
})
const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()

const visibleItems = computed(() => navItems.filter((item) => auth.hasPermission(item.permission)))
const pageTitle = computed(() => (typeof route.meta.title === 'string' ? route.meta.title : ''))

const switchingParty = ref(false)

async function switchToParty(partyId: number): Promise<void> {
  if (partyId === auth.user?.party_id || switchingParty.value) return
  switchingParty.value = true
  try {
    await auth.switchParty(partyId)
    toast.success('تم تبديل الجهة الحالية')
    void queryClient.invalidateQueries()
  } catch (error) {
    toast.error(errorMessage(error))
  } finally {
    switchingParty.value = false
  }
}

const mobileOpen = ref(false)
const isDark = ref(false)

function applyTheme(dark: boolean): void {
  isDark.value = dark
  document.documentElement.classList.toggle('dark', dark)
  localStorage.setItem('theme', dark ? 'dark' : 'light')
}

function toggleTheme(): void {
  applyTheme(!isDark.value)
}

onMounted(() => {
  const saved = localStorage.getItem('theme')
  applyTheme(saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches)
})

async function handleLogout(): Promise<void> {
  await auth.logout()
  await router.push({ name: 'login' })
}

const stoppingImpersonation = ref(false)

async function stopImpersonation(): Promise<void> {
  if (stoppingImpersonation.value) return
  stoppingImpersonation.value = true

  try {
    await auth.stopImpersonating()
    queryClient.clear()
    toast.success('تمت العودة إلى حسابك')
  } catch (error) {
    toast.error(errorMessage(error))
  } finally {
    stoppingImpersonation.value = false
  }
}

function initials(name: string | undefined): string {
  return name ? name.trim().charAt(0).toUpperCase() : '؟'
}
</script>

<template>
  <div class="flex min-h-screen w-full">
    <div
      v-if="mobileOpen"
      class="fixed inset-0 z-40 bg-black/50 print:hidden"
      @click="mobileOpen = false"
    />

    <aside
      :class="
        cn(
          'fixed inset-y-0 start-0 z-50 flex w-72 max-w-[85vw] shrink-0 flex-col bg-sidebar text-sidebar-foreground shadow-xl transition-transform duration-300 print:hidden',
          mobileOpen ? 'translate-x-0' : 'translate-x-full',
        )
      "
    >
      <div class="flex items-center gap-3 border-b border-sidebar-border px-5 py-4">
        <div class="flex size-10 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
          <ScrollText class="size-5" />
        </div>
        <div class="min-w-0">
          <p class="text-base font-bold leading-tight">{{ APP_SHORT_NAME }}</p>
          <p v-if="APP_TITLE !== APP_SHORT_NAME" class="truncate text-xs text-sidebar-foreground/70">
            {{ APP_TITLE }}
          </p>
        </div>
      </div>

      <nav class="flex-1 space-y-1 overflow-y-auto p-3">
        <RouterLink
          v-for="item in visibleItems"
          :key="item.name"
          :to="{ name: item.name }"
          :class="
            cn(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
              route.name === item.name ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-sidebar-foreground/85',
            )
          "
          @click="mobileOpen = false"
        >
          <component :is="item.icon" class="size-5 shrink-0" />
          {{ item.label }}
        </RouterLink>
      </nav>

      <div class="border-t border-sidebar-border p-4 space-y-3">
        <p class="text-[11px] leading-relaxed text-sidebar-foreground/60">
          اضغط Shift مرتين في أي حقل لإدراج نص جاهز
        </p>
        <div class="flex items-center gap-3">
          <div class="flex size-9 items-center justify-center rounded-full bg-sidebar-primary font-bold text-sidebar-primary-foreground">
            {{ initials(auth.user?.name) }}
          </div>
          <div class="min-w-0">
            <p class="truncate text-sm font-semibold">{{ auth.user?.name }}</p>
            <p class="text-xs text-sidebar-foreground/70">
              {{ auth.user?.permissions?.length ?? 0 }} صلاحية
            </p>
          </div>
        </div>
      </div>
    </aside>

    <div class="flex min-w-0 flex-1 flex-col">
      <div
        v-if="auth.user?.impersonator"
        class="fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border border-amber-600/50 bg-amber-500 px-3 py-1.5 text-xs font-medium text-white shadow-lg print:hidden"
        role="status"
      >
        <span class="truncate">
          أنت مسجل الآن باسم <bdi class="font-bold">{{ auth.user.name }}</bdi>
        </span>
        <Button
          size="sm"
          variant="secondary"
          class="h-6 rounded-full px-2 text-xs"
          :disabled="stoppingImpersonation"
          @click="stopImpersonation"
        >
          العودة لحسابي ({{ auth.user.impersonator.name }})
        </Button>
      </div>
      <div
        v-if="needRefresh"
        class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-primary px-4 py-2 text-center text-sm font-medium text-primary-foreground print:hidden"
      >
        <span>نسخة جديدة من التطبيق متاحة.</span>
        <Button size="sm" variant="secondary" @click="updateServiceWorker()">
          تحديث الآن
        </Button>
      </div>
      <header class="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur print:hidden sm:gap-3 sm:px-4 md:px-6">
        <Button variant="ghost" size="icon" class="shrink-0" aria-label="القائمة" @click="mobileOpen = true">
          <Menu class="size-5" />
        </Button>
        <h2 class="min-w-0 truncate text-base font-bold md:text-lg">{{ pageTitle }}</h2>
        <div class="ms-auto flex shrink-0 items-center gap-1 sm:gap-2">
          <DropdownMenu v-if="(auth.user?.parties?.length ?? 0) > 1">
            <DropdownMenuTrigger as-child>
              <button
                type="button"
                class="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-sm shadow-sm hover:bg-accent"
                aria-label="تبديل الجهة الحالية"
                :title="auth.currentParty?.name ?? undefined"
              >
                <Building2 class="size-4 shrink-0" />
                <span class="hidden max-w-40 truncate font-medium sm:block">{{ auth.currentParty?.name }}</span>
                <ChevronDown class="size-4 shrink-0 opacity-60" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="w-64">
              <DropdownMenuLabel>الجهة الحالية</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                v-for="party in auth.user?.parties ?? []"
                :key="party.id"
                :disabled="switchingParty || party.id === auth.user?.party_id"
                @select="switchToParty(party.id)"
              >
                <Check v-if="party.id === auth.user?.party_id" class="size-4 shrink-0" />
                <span v-else class="size-4 shrink-0" />
                <span class="truncate">{{ party.name }}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <span
            v-else-if="auth.currentParty"
            class="hidden items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-sm font-medium shadow-sm sm:flex"
            :title="auth.currentParty.name"
          >
            <Building2 class="size-4 shrink-0" />
            <span class="max-w-40 truncate">{{ auth.currentParty.name }}</span>
          </span>
          <Button variant="ghost" size="icon" aria-label="تبديل المظهر" @click="toggleTheme">
            <Sun v-if="isDark" class="size-5" />
            <Moon v-else class="size-5" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <button
                type="button"
                class="flex items-center gap-2 rounded-full border bg-card py-1 pe-2 ps-1 text-sm shadow-sm hover:bg-accent"
              >
                <span class="flex size-8 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground">
                  {{ initials(auth.user?.name) }}
                </span>
                <span class="hidden max-w-32 truncate font-medium sm:block">{{ auth.user?.name }}</span>
                <ChevronDown class="size-4 opacity-60" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="w-56">
              <DropdownMenuLabel>
                <div class="flex flex-col">
                  <span>{{ auth.user?.name }}</span>
                  <span class="text-xs font-normal text-muted-foreground">@{{ auth.user?.username }}</span>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem @select="router.push({ name: 'profile' })">
                <User class="size-4" />
                الملف الشخصي
              </DropdownMenuItem>
              <DropdownMenuItem @select="handleLogout">
                <LogOut class="size-4" />
                تسجيل الخروج
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <main class="w-full flex-1 p-4 md:p-6 print:p-0">
        <RouterView />
      </main>
    </div>

    <SnippetPicker />
  </div>
</template>
