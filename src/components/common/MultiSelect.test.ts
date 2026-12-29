import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MultiSelect from './MultiSelect.vue'

describe('MultiSelect', () => {
  it('renders selected options as removable chips', async () => {
    const wrapper = mount(MultiSelect, {
      props: {
        modelValue: [1],
        options: [
          { id: 1, label: 'Alpha' },
          { id: 2, label: 'Beta' },
        ],
        placeholder: 'اختر…',
      },
    })

    expect(wrapper.text()).toContain('Alpha')

    await wrapper.find('svg.lucide-x').trigger('click')

    const emitted = wrapper.emitted('update:modelValue')
    expect(emitted?.[0]?.[0]).toEqual([])
  })

  it('supports keyboard navigation: arrows move, Enter toggles', async () => {
    const wrapper = mount(MultiSelect, {
      attachTo: document.body,
      props: {
        modelValue: [] as number[],
        options: [
          { id: 1, label: 'Alpha' },
          { id: 2, label: 'Beta' },
          { id: 3, label: 'Gamma' },
        ],
        placeholder: 'اختر…',
      },
    })

    // Open the popover via the trigger button. Its content is teleported
    // outside the wrapper subtree, so query the document directly.
    await wrapper.find('button').trigger('click')
    await flushPromises()

    const searchInput = document.querySelector<HTMLInputElement>('input[placeholder="بحث…"]')
    expect(searchInput).not.toBeNull()

    const keydown = (key: string) =>
      searchInput?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))

    // Move down past the first item, then toggle the second with Enter.
    keydown('ArrowDown')
    await flushPromises()
    keydown('Enter')
    await flushPromises()

    const emitted = wrapper.emitted('update:modelValue')
    expect(emitted?.at(-1)?.[0]).toEqual([2])

    // ArrowUp from the second item wraps through the first to the last.
    keydown('ArrowUp')
    keydown('ArrowUp')
    await flushPromises()
    keydown('Enter')
    await flushPromises()

    const emittedAfterWrap = wrapper.emitted('update:modelValue')
    expect(emittedAfterWrap?.at(-1)?.[0]).toEqual([2, 3])

    wrapper.unmount()
    document.body.innerHTML = ''
  })

  it('clears the search input after each selection', async () => {
    const wrapper = mount(MultiSelect, {
      attachTo: document.body,
      props: {
        modelValue: [] as number[],
        options: [
          { id: 1, label: 'Alpha' },
          { id: 2, label: 'Beta' },
        ],
        placeholder: 'اختر…',
      },
    })

    await wrapper.find('button').trigger('click')
    await flushPromises()

    const searchInput = document.querySelector<HTMLInputElement>('input[placeholder="بحث…"]')
    expect(searchInput).not.toBeNull()
    if (!searchInput) return

    searchInput.value = 'alp'
    searchInput.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    expect(searchInput.value).toBe('alp')

    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushPromises()

    expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toEqual([1])
    expect(searchInput.value).toBe('')

    wrapper.unmount()
    document.body.innerHTML = ''
  })

  it('shows the placeholder when nothing is selected', () => {
    const wrapper = mount(MultiSelect, {
      props: {
        modelValue: [],
        options: [{ id: 1, label: 'Alpha' }],
        placeholder: 'اختر مشروعاً',
      },
    })

    expect(wrapper.text()).toContain('اختر مشروعاً')
  })
})
