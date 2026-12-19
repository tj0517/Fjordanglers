import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // The website's setup, not a copy (same as packages/db): one `.env.test`, one lane override, and
    // one fuse that aborts the run unless the database is on 127.0.0.1/localhost.
    setupFiles: ['../web/src/tests/setup.ts'],
    // Real password sign-ins: seconds, not milliseconds, when the website's suite runs beside this one.
    testTimeout: 30_000,
    exclude: ['**/node_modules/**', '**/.next/**'],
  },
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
})
