import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: { '@data': fromRoot('database/infodata') },
  },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: process.env.VITE_API_TARGET ?? 'http://localhost:3001', changeOrigin: true, xfwd: true },
    },
  },
  build: {
    rollupOptions: {
      input: { index: fromRoot('index.html'), player: fromRoot('player.html') },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react')) return 'vendor-react'
          if (id.includes('node_modules/dexie')) return 'vendor-dexie'
          return /\/database\/infodata\/(creatures|items|skills)\//.exec(id)?.[1]
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
})
