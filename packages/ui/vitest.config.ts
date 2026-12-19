import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // The app's setup, as in packages/db: one `.env.test` and one fuse against a remote database.
    setupFiles: ['../../apps/web/src/tests/setup.ts'],
    exclude: ['**/node_modules/**'],
  },
})
