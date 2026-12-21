import path from 'path'
import { defineConfig } from 'vitest/config'

/** Runs scripts/emails/export.tsx — see the top of that file. */
export default defineConfig({
  test: {
    environment: 'node',
    root: path.resolve(__dirname, '../..'),
    include: ['scripts/emails/export.tsx'],
    setupFiles: ['./src/tests/setup.ts'],
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, '../../src') },
  },
})
