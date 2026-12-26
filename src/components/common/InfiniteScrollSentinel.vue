<script setup lang="ts">
import { Loader2 } from 'lucide-vue-next'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    hasNextPage: boolean
    isFetchingNextPage: boolean
    itemCount: number
    finishedLabel?: string
  }>(),
  { finishedLabel: 'تم تحميل جميع السجلات' },
)

const emit = defineEmits<{ loadMore: [] }>()

const sentinel = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null

function maybeLoadMore(): void {
  if (props.hasNextPage && !props.isFetchingNextPage) emit('loadMore')
}

onMounted(() => {
  observer = new IntersectionObserver(
    (entries) => {
      if (entries[0]?.isIntersecting) maybeLoadMore()
    },
    { rootMargin: '200px' },
  )
  if (sentinel.value) observer.observe(sentinel.value)
})

// After a page loads the sentinel may still be within reach (short list that
// doesn't fill the viewport). IntersectionObserver won't fire again because
// the intersection state didn't change, so re-observe to re-check it.
watch(
  () => props.isFetchingNextPage,
  (fetching, wasFetching) => {
    if (wasFetching && !fetching && props.hasNextPage && sentinel.value && observer) {
      observer.unobserve(sentinel.value)
      observer.observe(sentinel.value)
    }
  },
)

onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div ref="sentinel" class="flex justify-center py-4">
    <Loader2 v-if="isFetchingNextPage" class="size-6 animate-spin text-muted-foreground" />
    <p v-else-if="!hasNextPage && itemCount > 0" class="text-sm text-muted-foreground">
      {{ finishedLabel }}
    </p>
  </div>
</template>
