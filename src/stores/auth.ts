import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api, fetchCsrfCookie } from '@/lib/api'
import type { Single, User } from '@/types/api'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const initialized = ref(false)

  const isAuthenticated = computed(() => user.value !== null)

  const currentParty = computed(
    () => user.value?.parties?.find((party) => party.id === user.value?.party_id) ?? null,
  )

  function clear(): void {
    user.value = null
  }

  async function fetchMe(): Promise<void> {
    try {
      const { data } = await api.get<Single<User>>('/api/v1/auth/me')
      user.value = data.data
    } catch {
      user.value = null
    } finally {
      initialized.value = true
    }
  }

  async function initialize(): Promise<void> {
    if (!initialized.value) {
      await fetchMe()
    }
  }

  async function login(username: string, password: string, remember = false): Promise<User> {
    await fetchCsrfCookie(true)
    const { data } = await api.post<Single<User>>('/api/v1/auth/login', {
      username,
      password,
      remember,
    })
    user.value = data.data
    initialized.value = true
    return data.data
  }

  async function impersonate(userId: number): Promise<User> {
    const { data } = await api.post<Single<User>>('/api/v1/auth/impersonate', { user_id: userId })
    user.value = data.data
    initialized.value = true
    return data.data
  }

  async function stopImpersonating(): Promise<User> {
    const { data } = await api.post<Single<User>>('/api/v1/auth/stop-impersonating')
    user.value = data.data
    initialized.value = true
    return data.data
  }

  async function switchParty(partyId: number): Promise<User> {
    const { data } = await api.post<Single<User>>('/api/v1/auth/switch-party', { party_id: partyId })
    user.value = data.data
    return data.data
  }

  async function logout(): Promise<void> {
    try {
      await api.post('/api/v1/auth/logout')
    } finally {
      clear()
    }
  }

  function hasPermission(permission?: string | string[]): boolean {
    if (!permission || (Array.isArray(permission) && permission.length === 0)) return true
    if (!user.value) return false

    const required = Array.isArray(permission) ? permission : [permission]
    return required.some((name) => user.value?.permissions?.includes(name) ?? false)
  }

  // Lets components re-read permissions after the auth user changes
  // (impersonation, party switch, logout/login).


  return {
    user,
    initialized,
    isAuthenticated,
    clear,
    fetchMe,
    initialize,
    login,
    logout,
    impersonate,
    stopImpersonating,
    currentParty,
    switchParty,
    hasPermission,
  }
})
