import axios, { type AxiosError, type AxiosRequestConfig, type AxiosRequestHeaders } from 'axios'

function resolveApiUrl(): string {
  const raw: string = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
  try {
    const url = new URL(raw)
    // Keep the API host identical to the page host for local dev: cookies
    // (incl. the JS-readable XSRF-TOKEN Sanctum/axios relies on) are scoped
    // per host, so opening the SPA at 127.0.0.1:5173 while calling
    // localhost:8000 makes axios send no CSRF token ("CSRF token mismatch").
    if (
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1') &&
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ) {
      url.hostname = window.location.hostname
    }
    return url.toString().replace(/\/$/, '')
  } catch {
    return raw
  }
}

export const apiUrl: string = resolveApiUrl()

// Bearer token issued by the login endpoint. The production SPA and
// API live on different registrable domains (custom frontend domain
// vs. the *.hostingersite.com API host), where browsers neither send
// SameSite=Lax session cookies cross-site nor let this origin's JS
// read them — so the SPA authenticates with the token instead. On
// same-site origins the token is sent alongside the cookie session.
const AUTH_TOKEN_KEY = 'mew-auth-token'

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY)
  } catch {
    return null
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(AUTH_TOKEN_KEY, token)
    else localStorage.removeItem(AUTH_TOKEN_KEY)
  } catch {
    // Storage unavailable (private mode/SSR): the in-memory session
    // state is unaffected, requests simply fall back to cookies.
  }
}

export const api = axios.create({
  baseURL: apiUrl,
  withCredentials: true,
  headers: {
    Accept: 'application/json',
  },
  paramsSerializer: {
    indexes: true,
  },
  // Axios >= 1.8 reads the XSRF cookie through the async Cookie Store API
  // and ships the raw URL-encoded value, which Laravel cannot decrypt
  // (verified: raw -> 419, decoded -> 200). Disable the automatic handling
  // and set the decoded header ourselves in the request interceptor below.
  xsrfCookieName: null as unknown as string,
  xsrfHeaderName: null as unknown as string,
})

export function readXsrfToken(): string | null {
  if (typeof document === 'undefined') return null
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim()
    if (trimmed.startsWith('XSRF-TOKEN=')) {
      const value = trimmed.slice('XSRF-TOKEN='.length)
      try {
        return decodeURIComponent(value)
      } catch {
        return value
      }
    }
  }
  return null
}

let csrfPromise: Promise<unknown> | null = null
let csrfFetched = false

export function fetchCsrfCookie(force = false): Promise<unknown> {
  if (force) {
    csrfFetched = false
    csrfPromise = null
  }
  if (!csrfPromise) {
    csrfPromise = api.get('/sanctum/csrf-cookie').then(() => {
      csrfFetched = true
    })
  }
  return csrfPromise
}

type RetryableConfig = AxiosRequestConfig & { _retry?: boolean }

let unauthorizedHandler: (() => void) | null = null

export function setUnauthorizedHandler(handler: () => void): void {
  unauthorizedHandler = handler
}

api.interceptors.request.use(async (config) => {
  const method = (config.method ?? 'get').toLowerCase()
  const mutating = ['post', 'put', 'patch', 'delete'].includes(method)
  const url = config.url ?? ''

  if (mutating && !url.includes('/sanctum/csrf-cookie') && !csrfFetched) {
    await fetchCsrfCookie()
  }

  const authToken = getAuthToken()
  if (authToken) {
    const headers = config.headers as unknown as {
      set?: (name: string, value: string) => void
      [key: string]: unknown
    }
    if (headers && typeof headers.set === 'function') {
      headers.set('Authorization', `Bearer ${authToken}`)
    } else {
      config.headers = { ...(config.headers as object), Authorization: `Bearer ${authToken}` } as unknown as AxiosRequestHeaders
    }
  }

  const xsrfToken = readXsrfToken()
  if (xsrfToken) {
    const headers = config.headers as unknown as {
      set?: (name: string, value: string) => void
      [key: string]: unknown
    }
    if (headers && typeof headers.set === 'function') {
      headers.set('X-XSRF-TOKEN', xsrfToken)
    } else {
      config.headers = { ...(config.headers as object), 'X-XSRF-TOKEN': xsrfToken } as unknown as AxiosRequestHeaders
    }
  }

  return config
})

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as RetryableConfig | undefined
    const status = error.response?.status

    if (status === 419 && config && !config._retry) {
      config._retry = true
      await fetchCsrfCookie(true)
      return api.request(config)
    }

    if (status === 401) {
      // The stored token (if any) is expired/revoked; drop it so the
      // next login starts clean.
      setAuthToken(null)
      unauthorizedHandler?.()
    }

    return Promise.reject(error)
  },
)

export function fieldErrors(error: unknown): Record<string, string[]> {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { errors?: Record<string, string[]> } | undefined
    return data?.errors ?? {}
  }
  return {}
}

export function firstFieldError(errors: Record<string, string[]>, field: string): string | undefined {
  return errors[field]?.[0]
}

export function errorMessage(error: unknown, fallback = 'حدث خطأ غير متوقع، حاول مرة أخرى'): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string } | undefined
    if (data?.message) return data.message
    if (error.response?.status === 403) return 'ليس لديك صلاحية للقيام بهذا الإجراء'
    if (error.response?.status === 401) return 'انتهت الجلسة، سجّل الدخول مرة أخرى'
  }
  return fallback
}
