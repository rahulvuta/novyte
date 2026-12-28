import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({ root: 'src/demo', base: './', plugins: [react()], build: { outDir: '../../dist/demo', emptyOutDir: true } })
