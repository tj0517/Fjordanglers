/**
 * Vitest global setup — runs before every test file.
 *
 * 1. Loads .env.test with override priority so no stale value from .env.local
 *    can reach the database client.
 * 2. In a lane (FA-1.67, `scripts/lane.sh`): `.env.development.local` starting with FA_LANE=<X>
 *    replaces only the database connection — the four variables in LANE_CONNECTION. Everything
 *    else (Stripe/Resend placeholders, app flags) stays as in .env.test, so a lane changes
 *    where tests connect, never what they assert. Without that file nothing changes (54421).
 * 3. Enforces the safety fuse: if NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_DB_URL, when set) does
 *    not point to 127.0.0.1 or localhost the entire run is aborted immediately — zero queries.
 *
 * `packages/db` runs its tests through this same file (its vitest.config.ts), so the env files are
 * found from this file's own place, not from the directory the run started in.
 */

import { existsSync, readFileSync } from 'fs'
import { resolve } from 'path'

const APP_DIR = resolve(__dirname, '../..')

function readEnvFile(name: string): Map<string, string> {
  const vars = new Map<string, string>()
  const text = readFileSync(resolve(APP_DIR, name), 'utf-8')
  for (const line of text.split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m != null) vars.set(m[1], m[2])
  }
  return vars
}

// Load .env.test — override:true so it wins over anything already in process.env.
try {
  for (const [k, v] of readEnvFile('.env.test')) process.env[k] = v
} catch {
  // .env.test missing — the fuse below will fire because the URL won't be localhost.
}

const LANE_CONNECTION = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_DB_URL',
] as const
const LANE_ENV = '.env.development.local'
if (existsSync(resolve(APP_DIR, LANE_ENV))) {
  const lane = readEnvFile(LANE_ENV)
  if (lane.has('FA_LANE')) {
    for (const k of LANE_CONNECTION) {
      const v = lane.get(k)
      if (v != null) process.env[k] = v
    }
  }
}

// SAFETY FUSE ─────────────────────────────────────────────────────────────────
// Integration tests INSERT rows into the database. If this URL points anywhere
// other than localhost the run must stop before the first query executes.
const isLocal = (u: string, scheme: string) => {
  try {
    const parsed = new URL(u)
    return parsed.protocol === scheme && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
  } catch {
    return false
  }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const dbUrl = process.env.SUPABASE_DB_URL
if (!isLocal(url, 'http:') || (dbUrl != null && !isLocal(dbUrl, 'postgresql:'))) {
  process.stderr.write(
    '\n' +
      '  SAFETY FUSE — test run aborted\n' +
      '\n' +
      `  NEXT_PUBLIC_SUPABASE_URL="${url}"${dbUrl != null ? ' / SUPABASE_DB_URL' : ''}\n` +
      '  does not point to 127.0.0.1 or localhost.\n' +
      '\n' +
      '  Integration tests INSERT rows into the database.\n' +
      '  Running them against a non-local Supabase instance is forbidden.\n' +
      '\n' +
      '  Fix: ensure .env.test sets\n' +
      '       NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421\n' +
      '\n',
  )
  process.exit(1)
}
