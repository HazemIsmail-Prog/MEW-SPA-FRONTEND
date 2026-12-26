import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import InfiniteScrollSentinel from './InfiniteScrollSentinel.vue'

type ObserverCallback = (entries: Array<{ isIntersecting: boolean }>) => void

let callback: ObserverCallback | null = null

function intersect(isIntersecting: boolean): void {
  callback?.([{ isIntersecting }])
}

beforeEach(() => {
  callback = null
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: ObserverCallback) {
        callback = cb
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('InfiniteScrollSentinel', () => {
  it('emits loadMore when the sentinel intersects and a next page exists', () => {
    const wrapper = mount(InfiniteScrollSentinel, {
      props: { hasNextPage: true, isFetchingNextPage: false, itemCount: 10 },
    })

    intersect(true)

    expect(wrapper.emitted('loadMore')).toHaveLength(1)
  })

  it('does not emit when not intersecting, already fetching, or no next page', async () => {
    const wrapper = mount(InfiniteScrollSentinel, {
      props: { hasNextPage: true, isFetchingNextPage: false, itemCount: 10 },
    })

    intersect(false)
    expect(wrapper.emitted('loadMore')).toBeUndefined()

    intersect(true)
    expect(wrapper.emitted('loadMore')).toHaveLength(1)

    await wrapper.setProps({ isFetchingNextPage: true })
    intersect(true)
    expect(wrapper.emitted('loadMore')).toHaveLength(1)

    await wrapper.setProps({ isFetchingNextPage: false, hasNextPage: false })
    intersect(true)
    expect(wrapper.emitted('loadMore')).toHaveLength(1)
  })

  it('shows a spinner while fetching the next page', () => {
    const wrapper = mount(InfiniteScrollSentinel, {
      props: { hasNextPage: true, isFetchingNextPage: true, itemCount: 10 },
    })

    expect(wrapper.find('svg.lucide-loader-circle').exists()).toBe(true)
  })

  it('shows the finished label only when loaded items exist and no next page remains', async () => {
    const wrapper = mount(InfiniteScrollSentinel, {
      props: { hasNextPage: false, isFetchingNextPage: false, itemCount: 10, finishedLabel: 'تم تحميل جميع المشاريع' },
    })

    expect(wrapper.text()).toContain('تم تحميل جميع المشاريع')

    await wrapper.setProps({ itemCount: 0 })
    expect(wrapper.text()).not.toContain('تم تحميل جميع المشاريع')
  })
})
