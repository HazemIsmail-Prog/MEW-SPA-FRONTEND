import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PartySelect from './PartySelect.vue'

const OPTIONS = Array.from({ length: 30 }, (_, i) => ({
  id: i + 1,
  name: `Party ${i + 1}`,
}))

vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(async () => ({ data: { data: OPTIONS } })),
  },
}))

afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  document.body.innerHTML = ''
})

describe('PartySelect', () => {
  it('scrolls the active option into view on ArrowDown and selects with Enter', async () => {
    const scrollIntoView = vi.fn()
    HTMLElement.prototype.scrollIntoView = scrollIntoView as typeof HTMLElement.prototype.scrollIntoView

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    const wrapper = mount(PartySelect, {
      attachTo: document.body,
      props: { placeholder: 'اختر الجهة' },
      global: { plugins: [[VueQueryPlugin, { queryClient }]] },
    })

    await wrapper.find('button').trigger('click')
    await flushPromises()

    const searchInput = document.querySelector<HTMLInputElement>('input[placeholder="بحث باسم الجهة…"]')
    expect(searchInput).not.toBeNull()

    const keydown = (key: string) =>
      searchInput?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))

    keydown('ArrowDown')
    await flushPromises()
    keydown('ArrowDown')
    await flushPromises()
    keydown('ArrowDown')
    await flushPromises()

    expect(scrollIntoView).toHaveBeenCalled()
    expect(document.querySelector('[data-active="true"]')?.textContent).toContain('Party 4')

    keydown('Enter')
    await flushPromises()

    expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toBe('4')

    wrapper.unmount()
  })

  it('hides the excluded party unless it is the current value', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    const wrapper = mount(PartySelect, {
      attachTo: document.body,
      props: { placeholder: 'اختر الجهة', excludeId: 1 },
      global: { plugins: [[VueQueryPlugin, { queryClient }]] },
    })

    await wrapper.find('button').trigger('click')
    await flushPromises()

    const optionTexts = [...document.querySelectorAll('button[data-active]')].map((button) =>
      button.textContent.trim(),
    )
    expect(optionTexts.length).toBeGreaterThan(0)
    expect(optionTexts).not.toContain('Party 1')
    expect(document.querySelector('[data-active="true"]')?.textContent).toContain('Party 2')

    wrapper.unmount()

    const selectedWrapper = mount(PartySelect, {
      attachTo: document.body,
      props: { placeholder: 'اختر الجهة', excludeId: 1, modelValue: '1' },
      global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }]] },
    })

    await selectedWrapper.find('button').trigger('click')
    await flushPromises()

    expect(document.querySelector('[data-active="true"]')?.textContent).toContain('Party 1')

    selectedWrapper.unmount()
  })
})
