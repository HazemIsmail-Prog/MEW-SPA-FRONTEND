<script setup lang="ts">
defineProps<{ message?: string }>()
</script>

<template>
  <p v-if="message" class="text-sm font-medium text-destructive">
    {{ message }}
  </p>
</template>
