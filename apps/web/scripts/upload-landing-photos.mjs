#!/usr/bin/env node
/**
 * FA-7.04 — puts the starting photos of a page built from sections into the Storage bucket `landing`.
 *
 * The photo list is read from the migration that created the page (every `"path": "<hub>/<page>/<file>"`
 * in it), and each file is taken by name from the assets folder — so the objects land exactly where
 * the page's data points. Nothing else is uploaded.
 *
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
 *     node scripts/upload-landing-photos.mjs <migration.sql> <assets-dir> [--dry-run]
 *
 * The pages so far, each run once with the assets of docs/design/iceland-2026-12/assets:
 *   iceland/day-trips   supabase/migrations/20261206000000_fa_704_iceland_day_trips_page.sql   (11 photos)
 *   iceland/salmon-day  supabase/migrations/20261208000000_fa_706_iceland_salmon_day_page.sql  (8 photos, FA-7.06)
 *   iceland/multi-day   supabase/migrations/20261209010000_fa_708_iceland_multi_day_page.sql  (9 photos, FA-7.08)
 *   iceland/trips       supabase/migrations/20261210000000_fa_707_iceland_trips_page.sql      (7 photos, FA-7.07)
 *
 * - The key is read from the environment only; nothing is read from a file and no key is printed.
 *   The script prints the target host and the object paths.
 * - An object that already exists is left as it is ("exists"): the script never overwrites a photo
 *   an admin may have swapped in the panel. Re-running it is safe.
 * - Size and type limits are the bucket's (10 MiB, jpeg/png/webp, migration 20261127010000); a file
 *   the bucket refuses is reported with the server's reason and the script exits non-zero.
 * - Against production tj runs it (FA-7.04 STOP); agents run it only against the local stack.
 */
import { readFileSync, existsSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const BUCKET = 'landing'
const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }
// The landing photo path rule (packages/db/src/shared/landing/photo.ts): relative, no "..", no "//".
const PATH_RE = /"path":\s*"([A-Za-z0-9][A-Za-z0-9._\-/]*)"/g

function fail(message) {
  console.error(`upload-landing-photos: ${message}`)
  process.exit(1)
}

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const [migrationFile, assetsDir] = args.filter(a => !a.startsWith('--'))
if (migrationFile == null || assetsDir == null) {
  fail('usage: node scripts/upload-landing-photos.mjs <migration.sql> <assets-dir> [--dry-run]')
}

const paths = [...new Set([...readFileSync(migrationFile, 'utf8').matchAll(PATH_RE)].map(m => m[1]))]
  .filter(p => !p.split('/').includes('..') && !p.includes('//'))
if (paths.length === 0) fail(`no photo paths found in ${migrationFile}`)

const files = paths.map(path => {
  const local = join(resolve(assetsDir), basename(path))
  const type = TYPES[extname(path).toLowerCase()]
  if (!existsSync(local)) fail(`${path}: no file ${basename(path)} in ${assetsDir}`)
  if (type == null) fail(`${path}: not a jpeg/png/webp file`)
  return { path, local, type }
})

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url) fail('SUPABASE_URL is not set')
let host
try { host = new URL(url).host } catch { fail('SUPABASE_URL is not a URL') }

console.log(`target: ${host} · bucket "${BUCKET}" · ${files.length} photos${dryRun ? ' · dry run' : ''}`)
if (dryRun) {
  for (const f of files) console.log(`  would upload  ${f.path}`)
  process.exit(0)
}
if (!key) fail('SUPABASE_SERVICE_ROLE_KEY is not set')

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
let failed = 0
for (const f of files) {
  const { error } = await db.storage.from(BUCKET).upload(f.path, readFileSync(f.local), { contentType: f.type, upsert: false })
  if (error == null) {
    console.log(`  uploaded  ${f.path}`)
  } else if (/exists|duplicate/i.test(error.message)) {
    console.log(`  exists    ${f.path}`)
  } else {
    failed += 1
    console.error(`  FAILED    ${f.path}: ${error.message}`)
  }
}
if (failed > 0) fail(`${failed} of ${files.length} photos not uploaded`)
console.log('done')
