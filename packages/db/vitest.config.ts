import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // The app's setup, not a copy: one `.env.test`, one lane override, and one fuse that aborts the
    // run unless the database is on 127.0.0.1/localhost.
    setupFiles: ['../../apps/web/src/tests/setup.ts'],
    exclude: ['**/node_modules/**'],
  },
})
