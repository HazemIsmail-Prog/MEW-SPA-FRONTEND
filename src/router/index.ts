import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useAuthStore } from '@/stores/auth'

declare module 'vue-router' {
  interface RouteMeta {
    guestOnly?: boolean
    permission?: string
    title?: string
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/auth/LoginView.vue'),
    meta: { guestOnly: true, title: 'تسجيل الدخول' },
  },
  {
    path: '/letters/:id/preview',
    name: 'letters-preview',
    component: () => import('@/views/letters/LetterPreviewView.vue'),
    meta: { title: 'معاينة الكتاب الصادر', permission: 'letters.view' },
  },
  {
    path: '/',
    component: AppLayout,
    children: [
      { path: '', redirect: { name: 'correspondences' } },
      {
        path: 'correspondences',
        name: 'correspondences',
        component: () => import('@/views/correspondences/CorrespondencesView.vue'),
        meta: { title: 'المراسلات', permission: 'correspondences.view' },
      },
      {
        path: 'follow-ups',
        name: 'follow-ups',
        component: () => import('@/views/correspondences/FollowUpsView.vue'),
        meta: { title: 'المتابعة', permission: 'correspondences.view' },
      },
      {
        path: 'correspondences/thread',
        name: 'correspondence-thread',
        component: () => import('@/views/correspondences/CorrespondenceThreadView.vue'),
        meta: { title: 'سلسلة المراسلات', permission: 'correspondences.view' },
      },
      {
        path: 'correspondences/:id',
        name: 'correspondence-details',
        component: () => import('@/views/correspondences/CorrespondenceDetailsPage.vue'),
        meta: { title: 'تفاصيل المراسلة', permission: 'correspondences.view' },
      },
      {
        path: 'letters',
        name: 'letters',
        component: () => import('@/views/letters/LettersView.vue'),
        meta: { title: 'الكتب الصادرة', permission: 'letters.view' },
      },
      {
        path: 'reports',
        name: 'reports',
        component: () => import('@/views/reports/ReportsView.vue'),
        meta: { title: 'تقارير المشاريع', permission: 'reports.view' },
      },
      {
        path: 'projects',
        name: 'projects',
        component: () => import('@/views/reference/ProjectsView.vue'),
        meta: { title: 'المشاريع', permission: 'projects.view' },
      },
      {
        path: 'parties',
        name: 'parties',
        component: () => import('@/views/reference/PartiesView.vue'),
        meta: { title: 'الجهات', permission: 'parties.view' },
      },
      {
        path: 'tags',
        name: 'tags',
        component: () => import('@/views/reference/TagsView.vue'),
        meta: { title: 'التصنيفات', permission: 'tags.view' },
      },
      {
        path: 'users',
        name: 'users',
        component: () => import('@/views/reference/UsersView.vue'),
        meta: { title: 'المستخدمون', permission: 'users.view' },
      },
      {
        path: 'vacations',
        name: 'vacations',
        component: () => import('@/views/calendar/VacationsView.vue'),
        meta: { title: 'الإجازات', permission: 'vacations.view' },
      },
      {
        path: 'meetings',
        name: 'meetings',
        component: () => import('@/views/calendar/MeetingsView.vue'),
        meta: { title: 'الاجتماعات', permission: 'meetings.view' },
      },
      {
        path: 'snippets',
        name: 'snippets',
        component: () => import('@/views/snippets/SnippetsView.vue'),
        meta: { title: 'النصوص الجاهزة', permission: 'snippets.view' },
      },
      {
        path: 'queue',
        name: 'queue',
        component: () => import('@/views/system/QueueView.vue'),
        meta: { title: 'عامل الطابور', permission: 'queue.restart' },
      },
      {
        path: 'profile',
        name: 'profile',
        component: () => import('@/views/profile/ProfileView.vue'),
        meta: { title: 'الملف الشخصي' },
      },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  await auth.initialize()

  if (to.meta.guestOnly && auth.isAuthenticated) {
    return { name: 'correspondences' }
  }

  if (!to.meta.guestOnly && !auth.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }

  if (to.meta.permission && !auth.hasPermission(to.meta.permission)) {
    return { name: 'correspondences' }
  }

  return true
})
