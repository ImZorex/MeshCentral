import preact from '@preact/preset-vite'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'
const GIT_SHA = process.env.MC_GIT_SHA || (() => { try { return execSync('git rev-parse --short HEAD', { cwd: fileURLToPath(new URL('..', import.meta.url)) }).toString().trim() } catch { return 'dev' } })()

// Dev-only: MeshCentral's session cookie is Secure+HttpOnly, which browsers drop over plain-HTTP
// LAN origins. Strip Secure here so the dev SPA works from other machines; in production the SPA
// is served by MeshCentral's own HTTPS port and this is irrelevant.
const demoteCookies = {
  configure(proxy: any) {
    proxy.on('proxyRes', (res: any) => {
      if (res.headers['set-cookie']) {
        res.headers['set-cookie'] = res.headers['set-cookie'].map((c: string) =>
          c.replace(/;\s*Secure/ig, '').replace(/;\s*SameSite=(Strict|None)/ig, '; SameSite=Lax'))
      }
    })
    // Note: MeshCentral derives its expected origin from the Host header when the web cert is
    // default (un-configured). With changeOrigin:false below, the browser's own host passes through
    // and origin validation matches naturally.
  }
}

export default defineConfig({
  base: '/m/',
  build: { outDir: '../public/m', emptyOutDir: true, sourcemap: false },
  define: { __GIT_SHA__: JSON.stringify(GIT_SHA) },
  plugins: [preact(), tailwindcss()],
  server: {
    https: {
      key: fileURLToPath(new URL('./.dev-cert/key.pem', import.meta.url)),
      cert: fileURLToPath(new URL('./.dev-cert/cert.pem', import.meta.url))
    },
    proxy: {
    // dev: forward to a locally running MeshCentral scratch server
    '/control.ashx': { target: 'https://localhost:8123', changeOrigin: false, secure: false, ws: true, ...demoteCookies },
    '/meshrelay.ashx': { target: 'https://localhost:8123', changeOrigin: false, secure: false, ws: true, ...demoteCookies },
    '/login': { target: 'https://localhost:8123', changeOrigin: false, secure: false, ...demoteCookies },
    '/loginpolicy': { target: 'https://localhost:8123', changeOrigin: false, secure: false },
    '/api': { target: 'https://localhost:8123', changeOrigin: false, secure: false, ...demoteCookies }
  } }
})