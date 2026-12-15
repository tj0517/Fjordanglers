#!/usr/bin/env node
/**
 * FA-7.15 — copies the experience pages' photos from their public URLs (bucket `guide-photos`) into
 * the `landing` bucket at the paths the page files use (data/cms/photo-plan.json).
 *
 *   node scripts/cms-content/copy-photos.mjs --dry-run
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/cms-content/copy-photos.mjs     ← tj, in FA-7.16
 *
 * - `--dry-run` sends only HEAD requests to the public source URLs: every one must answer 200. It
 *   prints the count, the sizes, the files over the bucket's 10 MiB limit and every target path,
 *   and checks each target against the contract: `experience/<experience_id>/…` for a page,
 *   `<hub>/_calendar/…` for a season calendar (editor.ts hubCalendarPhotoFolder).
 * - The real run uploads with `upsert: false`: an object that exists is left alone ("exists"),
 *   so nothing is ever overwritten, and nothing is deleted. A file over 10 MiB is skipped and
 *   listed (tj D 2026-12-15: convert it before use). Agents never run it against production.
 * - Every photo in the plan is copied, "do wyboru" ones included, so the panel can offer them.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const MAX_BYTES = 10 * 1024 * 1024
const BUCKET = 'landing'
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const HUBS = ['norway', 'sweden', 'finland', 'new-zealand', 'patagonia']
/** The landing path rule (photo.ts) + the folders of the contract. */
export const TARGET_RE = new RegExp(`^landing/(experience/${UUID}|(${HUBS.join('|')})/_calendar)/[A-Za-z0-9][A-Za-z0-9._-]*$`)

function fail(message) {
  console.error(`copy-photos: ${message}`)
  process.exit(1)
}

/** The plan, one entry per target (a photo used twice on a page is copied once). */
export function uniqueTargets(plan) {
  const byTarget = new Map()
  for (const p of plan) {
    const seen = byTarget.get(p.to)
    if (seen != null && seen.from !== p.from) throw new Error(`two different photos for one target: ${p.to}`)
    if (seen == null) byTarget.set(p.to, p)
  }
  return [...byTarget.values()].sort((a, b) => a.to.localeCompare(b.to))
}

async function pool(items, size, fn) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i) }
  }))
  return out
}

const mib = n => `${(n / 1048576).toFixed(2)} MiB`

async function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const planPath = resolve(args.find(a => !a.startsWith('--')) ?? 'data/cms/photo-plan.json')
  const targets = uniqueTargets(JSON.parse(readFileSync(planPath, 'utf8')))

  const badTargets = targets.filter(t => !TARGET_RE.test(t.to))
  if (badTargets.length > 0) fail(`${badTargets.length} target paths break the contract, e.g. ${badTargets[0].to}`)

  const heads = await pool(targets, 8, async t => {
    const res = await fetch(t.from, { method: 'HEAD' })
    return { ...t, status: res.status, bytes: Number(res.headers.get('content-length') ?? NaN), type: res.headers.get('content-type') }
  })
  const notOk = heads.filter(h => h.status !== 200)
  const tooBig = heads.filter(h => h.bytes > MAX_BYTES)
  const total = heads.reduce((n, h) => n + (Number.isFinite(h.bytes) ? h.bytes : 0), 0)
  const byUse = heads.reduce((m, h) => { const k = h.use.split(':')[0]; m[k] = (m[k] ?? 0) + 1; return m }, {})

  console.log(`plan: ${planPath}`)
  console.log(`${heads.length} photos to copy (${Object.entries(byUse).map(([k, v]) => `${v} ${k}`).join(', ')}) · ${mib(total)} in all`)
  console.log(`source answers: ${heads.filter(h => h.status === 200).length} × 200${notOk.length > 0 ? `, ${notOk.length} NOT 200` : ''}`)
  console.log(`target paths: ${heads.length} match the contract (experience/<id>/… or <hub>/_calendar/…)`)
  console.log(`over 10 MiB (skipped — convert first, tj D): ${tooBig.length}`)
  for (const h of tooBig) console.log(`  TOO LARGE ${mib(h.bytes)} ${h.type}  ${h.slug}  ${h.from.split('/').pop()}  → ${h.to}`)
  for (const h of notOk) console.log(`  NOT 200 (${h.status})  ${h.from}`)
  if (args.includes('--list')) for (const h of heads) console.log(`  ${String(h.status).padEnd(4)} ${mib(h.bytes).padStart(10)}  ${h.use.padEnd(28)} ${h.to}`)
  if (notOk.length > 0) fail(`${notOk.length} source photos are not reachable`)
  if (dryRun) { console.log('dry run — nothing uploaded, nothing overwritten, nothing deleted'); return }

  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) fail('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed for the real copy (tj, FA-7.16)')
  const { createClient } = await import('@supabase/supabase-js')
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  console.log(`target: ${new URL(url).host} · bucket "${BUCKET}"`)
  let failed = 0
  for (const h of heads) {
    if (h.bytes > MAX_BYTES) { console.log(`  skipped   ${h.to} (too large)`); continue }
    const res = await fetch(h.from)
    if (!res.ok) { failed++; console.error(`  FAILED    ${h.to}: source ${res.status}`); continue }
    const body = Buffer.from(await res.arrayBuffer())
    const path = h.to.slice(`${BUCKET}/`.length)
    const { error } = await db.storage.from(BUCKET).upload(path, body, { contentType: h.type ?? 'image/jpeg', upsert: false })
    if (error == null) console.log(`  uploaded  ${h.to}`)
    else if (/exists|duplicate/i.test(error.message)) console.log(`  exists    ${h.to}`)
    else { failed++; console.error(`  FAILED    ${h.to}: ${error.message}`) }
  }
  if (failed > 0) fail(`${failed} photos not copied`)
  console.log('done')
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
