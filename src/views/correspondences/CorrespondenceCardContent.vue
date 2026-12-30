<script setup lang="ts">
import { AlertTriangle, ListFilter, Paperclip } from 'lucide-vue-next'
import { computed } from 'vue'
import Badge from '@/components/ui/badge/Badge.vue'
import Button from '@/components/ui/button/Button.vue'
import Tooltip from '@/components/ui/tooltip/Tooltip.vue'
import type { CorrespondenceCardData } from '@/types/api'

const props = withDefaults(
  defineProps<{
    data: CorrespondenceCardData
    showPartyFilter?: boolean
  }>(),
  { showPartyFilter: false },
)

const emit = defineEmits<{ partyFilter: [id: number] }>()

function filterByParty(): void {
  if (props.data.partyId) {
    emit('partyFilter', props.data.partyId)
  }
}

const hasStepsColumn = computed(
  () => (props.data.stepsProgress?.total ?? props.data.pendingSteps.length) > 0,
)
</script>

<template>
  <div class="space-y-3 select-none">
    <div class="grid gap-4 lg:grid-cols-[3fr_2fr]">
      <div class="min-w-0 space-y-3" :class="hasStepsColumn ? '' : 'lg:col-span-2'">
        <div
          v-if="data.partyName"
          class="flex items-center justify-between gap-3"
        >
          <span class="flex min-w-0 items-center gap-1">
            <p v-if="data.partyName" class="truncate text-sm font-medium text-muted-foreground">
              {{ data.partyName }}
            </p>
            <Tooltip v-if="showPartyFilter && data.partyId" text="تصفية حسب هذه الجهة">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                class="size-6 shrink-0"
                aria-label="تصفية حسب هذه الجهة"
                @click="filterByParty"
              >
                <ListFilter class="size-3.5" />
              </Button>
            </Tooltip>
          </span>
        </div>

        <div class="flex flex-wrap items-start gap-2">
          <h3 class="min-w-0 flex-1 basis-48 break-words whitespace-pre-line text-lg font-bold leading-snug">{{ data.title }}</h3>
          <span
            v-if="(data.incompleteAttachmentsCount ?? 0) > 0"
            class="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-600/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400"
            title="مرفقات غير مكتملة: جارٍ رفعها أو التحقق منها، أو فشل رفعها"
          >
            <Paperclip class="size-3" />
            مرفقات غير مكتملة ({{ data.incompleteAttachmentsCount }})
          </span>
          <Badge v-if="data.alertable" variant="destructive" class="shrink-0 animate-pulse">
            <AlertTriangle class="size-3" />
            تنبيه متابعة
          </Badge>
        </div>

        <dl class="grid gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
          <div v-if="data.projectNames.length > 0" class="space-y-0.5 sm:col-span-2">
            <dd>
              <div class="flex flex-wrap justify-start gap-1.5">
                <Badge
                  v-for="(name, index) in data.projectNames"
                  :key="`${name}-${index}`"
                  variant="outline"
                  class="max-w-full whitespace-normal break-words text-start"
                >
                  {{ name }}
                </Badge>
              </div>
            </dd>
          </div>

        </dl>
      </div>

      <div
        v-if="hasStepsColumn"
        class="space-y-1.5 border-t pt-3 lg:border-s lg:border-t-0 lg:ps-4 lg:pt-0"
      >
        <Transition
          enter-active-class="transition-opacity duration-300"
          enter-from-class="opacity-0"
          leave-active-class="transition-opacity duration-150"
          leave-to-class="opacity-0"
        >
          <div
            v-if="data.stepsProgress && data.stepsProgress.total > 0"
            class="flex flex-col gap-1"
          >
            <span class="flex w-full items-center justify-between text-xs font-medium text-muted-foreground">
              <span class="font-medium text-emerald-600 dark:text-emerald-400">
                {{ data.stepsProgress.completed }} منجز
              </span>
              <span v-if="data.stepsProgress.pending > 0" class="text-destructive">
                {{ data.stepsProgress.pending }} متبقية
              </span>
            </span>
            <div
              class="h-2 w-full overflow-hidden rounded-full bg-muted"
              role="progressbar"
              :aria-valuenow="data.stepsProgress.completed"
              aria-valuemin="0"
              :aria-valuemax="data.stepsProgress.total"
              aria-label="تقدم الإجراءات"
            >
              <div
                class="h-full rounded-full bg-emerald-500 transition-[width] duration-300"
                :style="{ width: `${Math.round((data.stepsProgress.completed / data.stepsProgress.total) * 100)}%` }"
              />
            </div>
          </div>
        </Transition>

        <p
          v-if="data.pendingSteps.length > 0 && !(data.stepsProgress && data.stepsProgress.total > 0)"
          class="text-xs font-medium text-destructive sm:hidden"
        >
          {{ data.pendingSteps.length }} إجراء غير منجز
        </p>

        <ul v-if="data.pendingSteps.length > 0" class="hidden list-none space-y-1.5 sm:block">
          <li
            v-for="step in data.pendingSteps"
            :key="step.id"
            class="flex gap-2 text-red-500 dark:text-red-400"
          >
            <span class="mt-[7px] size-[5px] shrink-0 rounded-full bg-current" aria-hidden="true" />
            <span class="min-w-0 flex-1 whitespace-pre-line break-words text-sm leading-5">{{ step.action }}</span>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>
