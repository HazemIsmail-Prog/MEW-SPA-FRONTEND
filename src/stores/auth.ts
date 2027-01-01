import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api, fetchCsrfCookie, getAuthToken, setAuthToken } from '@/lib/api'
import type { Single, User } from '@/types/api'

// While impersonating in token mode, the original user's token is
// stashed here so stopping can present it to the API (which revokes
// it and issues a fresh one). Kept in sessionStorage so a closed tab
// does not leave a spare admin token behind in localStorage.
const IMPERSONATOR_TOKEN_KEY = 'mew-impersonator-token'

function stashImpersonatorToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(IMPERSONATOR_TOKEN_KEY, token)
    else sessionStorage.removeItem(IMPERSONATOR_TOKEN_KEY)
  } catch {
    // Storage unavailable: impersonation falls back to cookie mode.
  }
}

function readImpersonatorToken(): string | null {
  try {
    return sessionStorage.getItem(IMPERSONATOR_TOKEN_KEY)
  } catch {
    return null
  }
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const initialized = ref(false)

  const isAuthenticated = computed(() => user.value !== null)

  const currentParty = computed(
    () => user.value?.parties?.find((party) => party.id === user.value?.party_id) ?? null,
  )

  function clear(): void {
    user.value = null
    setAuthToken(null)
    stashImpersonatorToken(null)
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
    const { data } = await api.post<Single<User> & { token?: string }>('/api/v1/auth/login', {
      username,
      password,
      remember,
    })
    if (data.token) setAuthToken(data.token)
    user.value = data.data
    initialized.value = true
    return data.data
  }

  async function impersonate(userId: number): Promise<User> {
    const currentToken = getAuthToken()
    const { data } = await api.post<Single<User> & { token?: string }>('/api/v1/auth/impersonate', { user_id: userId })
    if (data.token) {
      // Token mode: stash our own token, then act with the target's.
      stashImpersonatorToken(currentToken)
      setAuthToken(data.token)
    }
    user.value = data.data
    initialized.value = true
    return data.data
  }

  async function stopImpersonating(): Promise<User> {
    const impersonatorToken = readImpersonatorToken()
    const { data } = await api.post<Single<User> & { token?: string }>(
      '/api/v1/auth/stop-impersonating',
      {},
      impersonatorToken
        ? { headers: { 'X-Impersonator-Token': impersonatorToken } }
        : undefined,
    )
    stashImpersonatorToken(null)
    if (data.token) {
      // The API revoked both tokens and issued a fresh one for us.
      setAuthToken(data.token)
    } else if (impersonatorToken) {
      setAuthToken(impersonatorToken)
    }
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
