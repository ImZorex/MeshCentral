import preact from '@preact/preset-vite'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [preact(), tailwindcss()],
  build: { outDir: 'dist', sourcemap: true },
  server: { proxy: {
    // dev: forward to a locally running MeshCentral scratch server
    '/control.ashx': { target: 'https://localhost:8123', changeOrigin: true, secure: false, ws: true },
    '/login': { target: 'https://localhost:8123', changeOrigin: true, secure: false },
    '/api': { target: 'https://localhost:8123', changeOrigin: true, secure: false }
  } }
})
