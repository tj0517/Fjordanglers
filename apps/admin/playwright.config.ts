import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from '@playwright/test'
// The vitest setup, not a copy: it puts the local (or the lane's) database into the env and ends the
// process unless that database is on 127.0.0.1/localhost.
import '../web/src/tests/setup'

// In a lane the panel runs on the lane's app port, otherwise on its own 3001.
const laneEnv = resolve(__dirname, '../web/.env.development.local')
const lanePort = existsSync(laneEnv)
  ? /^NEXT_PUBLIC_APP_URL=.*:(\d+)/m.exec(readFileSync(laneEnv, 'utf8'))?.[1]
  : undefined
const port = lanePort ?? '3001'

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // Every test has a guide of its own, so they run side by side on one dev server.
  fullyParallel: true,
  workers: 4,
  use: { baseURL: `http://localhost:${port}`, locale: 'en-GB' },
  webServer: {
    command: `pnpm exec next dev --turbo --port ${port}`,
    url: `http://localhost:${port}/login`,
    // Never a server somebody else started: it could be connected to another database.
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
