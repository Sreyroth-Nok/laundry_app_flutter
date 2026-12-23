/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In development the dashboard and the API look like one site: the browser calls
// /api/... on port 5173 and Vite forwards it to FastAPI. No CORS needed.
const backend = process.env.WASHMATE_API ?? 'http://127.0.0.1:8000'
const proxy = { '/api': backend, '/uploads': backend }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, strictPort: true, proxy },
  // `npm run preview` serves the built dist/ the way production does (one site, API forwarded),
  // to try the real build before deploying.
  preview: { port: 4173, strictPort: true, proxy },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Whole-page flows (log in, load, fill a form, save) on a busy machine running files in parallel.
    testTimeout: 15_000,
    // jsdom files are CPU-heavy: 4 at a time is faster AND steadier here than one per core.
    maxWorkers: 4,
  },
})
