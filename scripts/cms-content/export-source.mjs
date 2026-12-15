#!/usr/bin/env node
/**
 * FA-7.15 — exports the public content of the active experience offers into `data/cms/source/`.
 *
 *   FA_PUBLIC_SUPABASE_URL=… FA_PUBLIC_SUPABASE_KEY=<publishable key> \
 *     node scripts/cms-content/export-source.mjs [--out data/cms/source]
 *
 * Rules (tj 2026-12-15; the repository is public, so what is exported is disclosed):
 * - GET only, over the public REST API, with the publishable key. A secret or service-role key is
 *   refused before any request is built (key-guard.mjs). The key is never printed.
 * - Columns come from the explicit allowlist below — never `select=*`. The publishable key can read
 *   more than the site shows (e.g. `experience_prices`), so the allowlist is the only protection.
 *   Each column is one the experience page shows publicly today (v1 or v2).
 * - Never read: `experience_prices`, `experience_guides` (`guide_price_override_cents`), `guides`,
 *   `guide_private`, reviews, inquiries, any price column, any contact detail.
 * - Coyhaique gets no page (tj): it is not exported.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { checkPublicKey } from './key-guard.mjs'

/** Offers that get no CMS page (tj 2026-12-15). */
export const EXCLUDED_SLUGS = ['fly-fishing-coyhaique-aysen']

/** experience_pages: the public content columns (v1 or v2 renders each). `alias:path` keeps one key of a JSON column. */
export const PAGE_COLUMNS = [
  'id', 'slug', 'page_version', 'offer_mode',
  'experience_name', 'country', 'region',
  'meta_title', 'meta_description',
  'hero_image_url', 'og_image_url', 'gallery_image_urls', 'content_photo_urls', 'views_image_urls',
  'intro_text', 'story_text', 'content_blocks', 'species_details', 'catches_text',
  'target_species', 'technique', 'environment', 'difficulty', 'physical_effort', 'non_angler_friendly',
  'rod_setup', 'boats', 'accommodations', 'special_attractions',
  'season_start', 'season_end', 'best_months', 'season_months', 'peak_months', 'season_periods',
  'location_lat', 'location_lng', 'meeting_point_name', 'meeting_point_description',
  'walking_km_min', 'walking_km_max', 'hero_facts',
  'includes', 'excludes', 'what_to_bring', 'faq',
  // license_info: only the keys v2 renders (`steps` and the legacy `buy_url` are not shown).
  'license_required:license_info->required', 'license_links:license_info->links', 'license_price_text:license_info->price_text',
  'tip_guidance_text', 'day_schedule', 'weather_policy_text', 'offer_eta_text',
  'nearest_airport', 'suggested_lodging',
  'min_days', 'max_days', 'max_anglers_per_guide', 'response_sla_hours',
]

/** experience_page_options: the public text of an option. No price columns (see the task's open point on option prices). */
export const OPTION_COLUMNS = [
  'id', 'experience_page_id', 'sort_order', 'kind', 'label', 'description',
  'catches_text', 'target_species', 'boats', 'content_blocks', 'special_attractions',
  'season_months', 'peak_months', 'meeting_point_name', 'meeting_point_description',
  'what_to_bring', 'includes', 'excludes', 'location_lat', 'location_lng',
  'duration_days_min', 'duration_days_max', 'sample_itinerary',
]

/**
 * What today's template of the offer actually draws (FA-7.15 inventory of ExperienceV1 / ExperienceV2,
 * report of 2026-12-15). A column the offer's template does not show is not public, so it is dropped
 * here and only counted. `null` = shown by both templates.
 */
const V1_ONLY = ['og_image_url', 'content_photo_urls', 'views_image_urls', 'target_species', 'difficulty', 'physical_effort',
  'non_angler_friendly', 'rod_setup', 'boats', 'accommodations', 'special_attractions', 'season_start', 'season_end', 'best_months']
const V2_ONLY = ['offer_mode', 'season_periods', 'walking_km_min', 'walking_km_max', 'hero_facts', 'license_required', 'license_links',
  'license_price_text', 'tip_guidance_text', 'day_schedule', 'weather_policy_text', 'offer_eta_text', 'nearest_airport',
  'suggested_lodging', 'min_days', 'max_days', 'max_anglers_per_guide', 'response_sla_hours']
/** v1 with options (tabs): these page-level blocks are not drawn; each option carries its own (ExperienceV1 options mode). */
const V1_OPTIONS_MODE_HIDDEN = ['content_blocks', 'special_attractions', 'what_to_bring', 'includes', 'excludes']
/** Keys of a species entry v2 does not read. */
const V2_SPECIES_HIDDEN = ['peak_months']
/** Option columns v1 maps but does not draw. */
const OPTION_HIDDEN = ['location_lat', 'location_lng']

const isEmpty = v => v == null || v === '' || (Array.isArray(v) && v.length === 0)

/**
 * The offer as its public page shows it today: columns the template does not draw become null,
 * options on a v2 page are dropped (v2 draws only `archetype` / `addon`; every option is `variant`).
 * Returns the public row and the names of the non-empty columns it dropped (never their values).
 */
export function publicView(page, options) {
  const row = { ...page }
  const hidden = []
  const drop = col => { if (!isEmpty(row[col])) hidden.push(col); row[col] = null }
  const v2 = row.page_version === 2
  for (const col of v2 ? V1_ONLY : V2_ONLY) drop(col)
  if (v2 && row.offer_mode !== 'fixed') drop('day_schedule')
  if (v2 && Array.isArray(row.species_details)) {
    row.species_details = row.species_details.map(sp => {
      const out = { ...sp }
      for (const k of V2_SPECIES_HIDDEN) { if (!isEmpty(out[k])) hidden.push(`species_details.${k}`); delete out[k] }
      return out
    })
  }
  let shownOptions = []
  if (v2) {
    const drawn = options.filter(o => o.kind === 'archetype' || o.kind === 'addon')
    if (drawn.length < options.length) hidden.push(`options(${options.length - drawn.length} not archetype/addon)`)
    shownOptions = drawn
  } else {
    shownOptions = options
    if (options.length > 0) for (const col of V1_OPTIONS_MODE_HIDDEN) drop(col)
  }
  shownOptions = shownOptions.map(o => {
    const out = { ...o }
    for (const k of OPTION_HIDDEN) { if (!isEmpty(out[k])) hidden.push(`option.${k}`); delete out[k] }
    return out
  })
  return { row: { ...row, options: shownOptions }, hidden: [...new Set(hidden)] }
}

function fail(message) {
  console.error(`export-source: ${message}`)
  process.exit(1)
}

async function get(base, key, path) {
  const res = await fetch(new URL(`/rest/v1/${path}`, base), {
    method: 'GET',
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' },
  })
  if (!res.ok) fail(`GET ${path.split('?')[0]} → ${res.status} ${await res.text()}`)
  return res.json()
}

async function main() {
  const args = process.argv.slice(2)
  const outIdx = args.indexOf('--out')
  const outDir = resolve(outIdx >= 0 ? args[outIdx + 1] : 'data/cms/source')

  // The key is checked first: nothing below runs with a refused key.
  const verdict = checkPublicKey(process.env.FA_PUBLIC_SUPABASE_KEY ?? '')
  if (!verdict.ok) fail(`key refused — ${verdict.reason}. No request was sent.`)
  const key = /** @type {string} */ (process.env.FA_PUBLIC_SUPABASE_KEY).trim()
  const url = process.env.FA_PUBLIC_SUPABASE_URL
  if (!url) fail('FA_PUBLIC_SUPABASE_URL is not set')
  let base
  try { base = new URL(url) } catch { fail('FA_PUBLIC_SUPABASE_URL is not a URL') }

  const excluded = `(${EXCLUDED_SLUGS.join(',')})`
  const pages = await get(base, key,
    `experience_pages?select=${PAGE_COLUMNS.join(',')}&status=eq.active&slug=not.in.${excluded}&order=slug.asc`)
  if (!Array.isArray(pages) || pages.length === 0) fail('no active offers returned')
  const ids = pages.map(p => p.id)
  const options = await get(base, key,
    `experience_page_options?select=${OPTION_COLUMNS.join(',')}&experience_page_id=in.(${ids.join(',')})&order=experience_page_id.asc,sort_order.asc,id.asc`)

  mkdirSync(outDir, { recursive: true })
  // The folder mirrors the export: a file of an offer no longer exported is removed.
  for (const f of readdirSync(outDir)) if (f.endsWith('.json')) rmSync(join(outDir, f))
  for (const page of pages) {
    const own = options.filter(o => o.experience_page_id === page.id).map(o => { const copy = { ...o }; delete copy.experience_page_id; return copy })
    const { row, hidden } = publicView(page, own)
    writeFileSync(join(outDir, `${page.slug}.json`), `${JSON.stringify(row, null, 2)}\n`)
    if (hidden.length > 0) console.log(`  ${page.slug}: not public today, not exported — ${hidden.join(', ')}`)
  }
  console.log(`host: ${base.host} · ${pages.length} offers · ${options.length} options → ${outDir}`)
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
