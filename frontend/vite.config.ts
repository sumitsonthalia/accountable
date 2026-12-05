import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// PORT and ACCOUNTABLE_API_URL let the end-to-end tests run their own copy of the app.
const port = Number(process.env.PORT ?? 5173)
const api = process.env.ACCOUNTABLE_API_URL ?? 'http://127.0.0.1:8000'

export default defineConfig({
  plugins: [react()],
  server: {
    port,
    strictPort: true,
    proxy: { '/api': { target: api } },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    // F-SPEED: every unit test runs in under a second here. CI's machines are slower.
    testTimeout: process.env.CI ? 5_000 : 1_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test-setup.ts'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
})
