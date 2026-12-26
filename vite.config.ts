import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const appName = (env.VITE_APP_NAME || 'إدارة المراسلات والمشاريع | MEW').trim()
  const parts = appName
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean)
  const appTitle = parts.length > 1 ? parts.slice(0, -1).join(' | ') : appName
  const appShortName = parts.length > 1 ? parts[parts.length - 1] : appName

  return {
  plugins: [
    {
      name: 'html-app-name',
      transformIndexHtml(html) {
        return html
          .replaceAll('%APP_NAME%', appName)
          .replaceAll('%APP_TITLE%', appTitle)
          .replaceAll('%APP_SHORT_NAME%', appShortName)
      },
    },
    vue(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: appName,
        short_name: appShortName,
        description: appTitle,
        lang: 'ar',
        dir: 'rtl',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#427d9d',
        background_color: '#ffffff',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,jpeg,ico,woff,woff2,ttf,otf}'],
        navigateFallback: '/index.html',
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
  },
  }
})
