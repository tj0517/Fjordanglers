import { generateKeyPairSync, randomBytes } from 'node:crypto'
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


// The public site stands beside the panel on the next port (FA-A.30): a production build, because in
// development Next caches nothing and "the change is on the site at once" would prove nothing.
const sitePort = String(Number(port) + 1)
const site = `http://localhost:${sitePort}`
// Both apps get the same throw-away secret; Playwright starts them from this one evaluation.
// RESEND_DEV_FAKE: no test of the panel sends a real mail ("Send test to me", FA-7.19).
const shared = { PANEL_SITE_SECRET: randomBytes(32).toString('hex'), PUBLIC_SITE_URL: site, RESEND_DEV_FAKE: '1' }
process.env.E2E_SITE_URL = site

// The panel as it runs in production (FA-A.43): only a build prefetches links and cuts the work up as Vercel
// does. Its database has a road in front of it, which the tests make as long as they need.
const builtPort = String(Number(port) + 2)
const slowDatabase = `http://127.0.0.1:${Number(port) + 3}`
process.env.E2E_SLOW_DATABASE_URL = slowDatabase

/** Throw-away push keys, so that push counts as set up (FA-M.24); PUSH_DEV_FAKE keeps it from sending. */
function pushKeys() {
  const { x = '', y = '', d = '' } = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' })
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')])
  return { VAPID_PUBLIC_KEY: point.toString('base64url'), VAPID_PRIVATE_KEY: d, VAPID_SUBJECT: 'mailto:e2e@seed.test', PUSH_DEV_FAKE: '1' }
}

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // Every test has a guide or a page of its own, so they run side by side on one pair of servers.
  fullyParallel: true,
  workers: 4,
  use: { locale: 'en-GB' },
  projects: [
    { name: 'panel', testIgnore: 'built/**', use: { baseURL: `http://localhost:${port}` } },
    // One at a time: they share the length of the road, and they measure.
    { name: 'built', testMatch: 'built/**/*.spec.ts', workers: 1, fullyParallel: false, use: { baseURL: `http://localhost:${builtPort}` } },
  ],
  // Never a server somebody else started: it could be connected to another database.
  webServer: [
    {
      command: `pnpm exec next dev --turbo --port ${port}`,
      url: `http://localhost:${port}/login`,
      env: shared,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `pnpm exec next build && pnpm exec next start --port ${sitePort}`,
      cwd: '../web',
      url: `${site}/login`,
      // Stripe and the AI answer locally (FA-A.26): the e2e has placeholder keys and calls no provider.
      // Twilio too (FA-A.24): fake settings, so SMS counts as set up; PROVIDERS_DEV_FAKE keeps it from sending.
      env: {
        ...shared, NEXT_PUBLIC_APP_URL: site, PROVIDERS_DEV_FAKE: '1',
        TWILIO_ACCOUNT_SID: 'ACe2e-not-real', TWILIO_AUTH_TOKEN: 'e2e-not-real', TWILIO_SMS_FROM: '+15005550006',
        // Calendar connecting is on (FA-A.16): the panel asks the site before it issues a calendar link.
        CALENDAR_LINK_KEY: randomBytes(32).toString('base64'),
        // Offer pages as visitors get them; the test env has the old layout, without client reviews (FA-A.39).
        EXPERIENCE_V2_ENABLED: 'true',
        NODE_OPTIONS: `--require ${resolve(__dirname, 'e2e/steady-clock.cjs')}`,
        ...pushKeys(),
      },
      reuseExistingServer: false,
      timeout: 300_000,
    },
    {
      command: `node e2e/slow-database.mjs ${new URL(slowDatabase).port} ${process.env.NEXT_PUBLIC_SUPABASE_URL}`,
      url: `${slowDatabase}/__calls`,
      reuseExistingServer: false,
    },
    {
      command: `pnpm exec next build && pnpm exec next start --port ${builtPort}`,
      url: `http://localhost:${builtPort}/login`,
      env: { ...shared, NEXT_PUBLIC_SUPABASE_URL: slowDatabase },
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
})
