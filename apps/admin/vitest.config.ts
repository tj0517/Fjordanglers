import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  // `import logo from './x.png'` is an object with the size in Next, a plain path in Vite.
  plugins: [{
    name: 'next-static-image',
    enforce: 'pre',
    load: id => (id.endsWith('.png') ? 'export default { src: "/test.png", width: 1, height: 1 }' : undefined),
  }],
  test: {
    environment: 'node',
    globals: true,
    // The website's setup, not a copy (same as packages/db): one `.env.test`, one lane override, and
    // one fuse that aborts the run unless the database is on 127.0.0.1/localhost.
    setupFiles: ['../web/src/tests/setup.ts'],
    // Real password sign-ins: seconds, not milliseconds, when the website's suite runs beside this one.
    testTimeout: 30_000,
    // e2e/ is Playwright's.
    exclude: ['**/node_modules/**', '**/.next/**', 'e2e/**'],
  },
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
})
