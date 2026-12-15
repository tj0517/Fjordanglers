import { defineConfig } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

function loadEnvFile(path: string): void {
  const raw = readFileSync(path, 'utf8')
  for (const line of raw.split('\n')) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/)
    if (m && process.env[m[1]] == null) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
    }
  }
}

// In a lane (FA-1.67, `scripts/lane.sh`): `.env.development.local` starting with FA_LANE=<X> is the
// whole env, and the app runs on the lane's port (NEXT_PUBLIC_APP_URL). `.env.local` is never read
// there — lane.sh refuses a lane that has one. Outside a lane: .env.local and localhost:3000, as before.
const laneEnv = resolve(__dirname, '.env.development.local')
const inLane = existsSync(laneEnv) && /^FA_LANE=/m.test(readFileSync(laneEnv, 'utf8'))
try {
  // Load the env at config-parse time so all tests see the variables
  loadEnvFile(resolve(__dirname, inLane ? '.env.development.local' : '.env.local'))
} catch {
  // .env.local absent in CI — rely on environment variables being set externally
}
const baseURL = inLane ? (process.env.NEXT_PUBLIC_APP_URL ?? '') : 'http://localhost:3000'

export default defineConfig({
  testDir: './scripts/proofs',
  testMatch: '**/*.spec.ts',
  timeout: 60_000,
  use: {
    baseURL,
    headless:  true,
    locale:    'en-GB',
  },
  // Single worker — the walk is stateful; no parallel runs
  workers: 1,
})
