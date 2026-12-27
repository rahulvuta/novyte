import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const POLICY = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; base-uri 'none'; form-action 'none'"

export default defineConfig({
  plugins: [
    react(),
    {
      // The built window can load its own files and reach no network at all. Live reload needs more, so not in development.
      name: 'content-policy',
      apply: 'build',
      transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' }],
    },
  ],
})
