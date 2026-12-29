<script setup lang="ts">
import { Search } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import Button from '@/components/ui/button/Button.vue'
import Input from '@/components/ui/input/Input.vue'
import { cn } from '@/lib/utils'

export interface PermissionPickerOption {
  id: number
  name: string
  label: string
  group: string
}

const model = defineModel<number[]>({ default: () => [] })

const props = defineProps<{
  options: PermissionPickerOption[]
}>()

const query = ref('')

const groups = computed(() => {
  const q = query.value.trim().toLowerCase()
  const filtered = q
    ? props.options.filter(
        (option) =>
          option.label.includes(q) ||
          option.name.toLowerCase().includes(q) ||
          option.group.includes(q),
      )
    : props.options

  const grouped = new Map<string, PermissionPickerOption[]>()

  for (const option of filtered) {
    const list = grouped.get(option.group) ?? []
    list.push(option)
    grouped.set(option.group, list)
  }

  return [...grouped.entries()].map(([name, options]) => ({ name, options }))
})

function isSelected(id: number): boolean {
  return model.value.includes(id)
}

function togglePermission(id: number, checked: boolean): void {
  model.value = checked
    ? [...new Set([...model.value, id])]
    : model.value.filter((value) => value !== id)
}

function selectGroup(ids: number[]): void {
  model.value = [...new Set([...model.value, ...ids])]
}

function clearGroup(ids: number[]): void {
  model.value = model.value.filter((id) => !ids.includes(id))
}
</script>

<template>
  <div class="space-y-3 rounded-md border p-3">
    <div class="flex flex-wrap items-center gap-2">
      <div class="relative min-w-52 flex-1">
        <Search class="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input v-model="query" placeholder="بحث في الصلاحيات…" class="ps-9" />
      </div>
      <span class="text-xs text-muted-foreground">
        تم تحديد {{ model.length }} من {{ options.length }} صلاحية
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        class="h-7 text-xs"
        :disabled="model.length === 0"
        @click="model = []"
      >
        مسح الكل
      </Button>
    </div>

    <div class="max-h-80 space-y-4 overflow-y-auto pe-1">
      <div v-for="group in groups" :key="group.name" class="space-y-2">
        <div class="flex items-center justify-between gap-2 border-b pb-1">
          <h4 class="text-sm font-semibold">
            {{ group.name }}
            <span class="font-normal text-xs text-muted-foreground">
              ({{ group.options.filter((o) => isSelected(o.id)).length }}/{{ group.options.length }})
            </span>
          </h4>
          <span class="flex gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-6 px-2 text-xs"
              @click="selectGroup(group.options.map((o) => o.id))"
            >
              تحديد الكل
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="h-6 px-2 text-xs"
              @click="clearGroup(group.options.map((o) => o.id))"
            >
              مسح
            </Button>
          </span>
        </div>

        <div class="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <label
            v-for="option in group.options"
            :key="option.id"
            class="flex cursor-pointer items-start gap-2 text-sm"
            :class="isSelected(option.id) && 'font-medium'"
          >
            <input
              type="checkbox"
              class="mt-0.5 size-4 shrink-0 accent-primary"
              :checked="isSelected(option.id)"
              @change="togglePermission(option.id, ($event.target as HTMLInputElement).checked)"
            />
            <span class="min-w-0">
              <span class="block">{{ option.label }}</span>
              <span class="block break-words text-xs text-muted-foreground" dir="ltr">{{ option.name }}</span>
            </span>
          </label>
        </div>
      </div>

      <p v-if="groups.length === 0" class="py-3 text-center text-sm text-muted-foreground">
        لا توجد صلاحيات مطابقة
      </p>
    </div>

    <p :class="cn('text-xs text-muted-foreground', model.length === 0 && 'hidden')">
      الصلاحيات المحددة تُحفظ عند حفظ المستخدم.
    </p>
  </div>
</template>
