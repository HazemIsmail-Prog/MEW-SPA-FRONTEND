import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SnippetPicker from './SnippetPicker.vue'

const SNIPPETS = Array.from({ length: 30 }, (_, i) => ({
  id: i + 1,
  user_id: 1,
  content: `Snippet ${i + 1}`,
}))

vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(async () => ({ data: { data: SNIPPETS } })),
  },
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ isAuthenticated: true }),
}))

afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  document.body.innerHTML = ''
})

describe('SnippetPicker', () => {
  it('scrolls the active snippet into view on ArrowDown and inserts it with Enter', async () => {
    const scrollIntoView = vi.fn()
    HTMLElement.prototype.scrollIntoView = scrollIntoView as typeof HTMLElement.prototype.scrollIntoView

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    const wrapper = mount(SnippetPicker, {
      attachTo: document.body,
      global: {
        plugins: [[VueQueryPlugin, { queryClient }]],
        stubs: { RouterLink: RouterLinkStub },
      },
    })

    const textarea = document.createElement('textarea')
    document.body.appendChild(textarea)

    const shiftKeydown = (key: string) =>
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))

    shiftKeydown('Shift')
    shiftKeydown('Shift')
    await flushPromises()

    const searchInput = document.querySelector<HTMLInputElement>('input[placeholder="بحث في النصوص الجاهزة…"]')
    expect(searchInput).not.toBeNull()

    const searchKeydown = (key: string) =>
      searchInput?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))

    searchKeydown('ArrowDown')
    await flushPromises()
    searchKeydown('ArrowDown')
    await flushPromises()
    searchKeydown('ArrowDown')
    await flushPromises()

    expect(scrollIntoView).toHaveBeenCalled()
    expect(document.querySelector('[data-active="true"]')?.textContent).toContain('Snippet 4')

    searchKeydown('Enter')
    await flushPromises()

    expect(textarea.value).toContain('Snippet 4')

    wrapper.unmount()
  })
})
