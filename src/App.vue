<script setup lang="ts">
import { ConfigProvider } from 'reka-ui'
import { Toaster } from 'vue-sonner'
</script>

<template>
  <ConfigProvider dir="rtl">
    <RouterView />
    <Toaster position="top-center" rich-colors dir="rtl" />
  </ConfigProvider>
</template>
