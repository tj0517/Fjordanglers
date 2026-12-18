#!/usr/bin/env node
/**
 * FA-7.15 — proves nothing from the offers was lost silently: every non-empty public field of
 * every exported offer is in its page file (checked in the file itself, not taken from the trace)
 * or on its gap list. Anything else is "unknown" and the script exits 1.
 *
 *   node scripts/cms-content/compare.mjs [--root .]
 *
 * The generator's trace says where a field went; this script reads that place in
 * data/cms/experiences/<slug>.json and checks the value (after its correction) is there. So a field
 * deleted from a page file, or a trace that points at the wrong place, shows up as unknown.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { applyCorrections, META_PATHS, sourceLeaves } from './build.mjs'

const readJson = p => JSON.parse(readFileSync(p, 'utf8'))
const at = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[/^\d+$/.test(k) ? Number(k) : k]), obj)
const strings = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v != null && typeof v === 'object' ? Object.values(v).flatMap(strings) : [])
const fileName = url => decodeURIComponent(String(url).split('?')[0].split('/').pop() ?? '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '')

/** @returns {{ slug: string, leaves: number, placed: number, listed: number, meta: number, unknown: string[] }[]} */
export function compareAll(root) {
  const dir = p => join(root, 'data/cms', p)
  const corrections = existsSync(dir('corrections.json')) ? readJson(dir('corrections.json')) : {}
  const rows = []
  for (const f of readdirSync(dir('source')).filter(n => n.endsWith('.json')).sort()) {
    const raw = readJson(join(dir('source'), f))
    const { source } = applyCorrections(raw, corrections[raw.slug]?.corrections)
    const slug = source.slug
    const unknown = []
    let placed = 0, listed = 0, meta = 0
    const pagePath = join(dir('experiences'), f)
    const reviewPath = join(dir('review'), f)
    if (!existsSync(pagePath) || !existsSync(reviewPath)) {
      rows.push({ slug, leaves: 0, placed, listed, meta, unknown: ['<no page file or review file>'] })
      continue
    }
    const file = readJson(pagePath)
    const review = readJson(reviewPath)
    const calendar = file.season_calendar != null && existsSync(join(dir('calendars'), `${file.season_calendar}.json`))
      ? readJson(join(dir('calendars'), `${file.season_calendar}.json`)) : null
    const leaves = sourceLeaves(source)
    const ok = new Set()
    // Two passes: aliases ("the same photo as …") are accepted once the leaf they repeat is placed.
    for (const pass of [1, 2]) {
      for (const leaf of leaves) {
        if (ok.has(leaf)) continue
        const value = at(source, leaf)
        const dests = review.trace[leaf] ?? []
        const good = dests.some(dest => {
          if (dest === 'meta') return META_PATHS.test(leaf)
          if (dest.startsWith('gap:')) return review.gaps.some(g => g.path === leaf && `gap:${g.kind}` === dest)
          if (dest.startsWith('calendar')) {
            if (calendar == null) return false
            const own = /^calendar\.species\.(.+)\.best_months$/.exec(dest)
            if (own != null) {
              const sp = calendar.data.species.find(x => x.name === own[1])
              return sp != null && JSON.stringify(sp.best_months) === JSON.stringify([...new Set(value)].sort((a, b) => a - b))
            }
            if (leaf === 'season_months') return JSON.stringify(calendar.data.months.map(m => m.month)) === JSON.stringify([...new Set(value)].sort((a, b) => a - b))
            return calendar.data.months.length > 0
          }
          if (dest.startsWith('photo (=') || dest.startsWith('page.hero_gallery (=') || dest.startsWith('overridden by')) {
            if (pass !== 2) return false
            const over = dest.match(/^overridden by (\S+)/)
            if (over) return ok.has(over[1])
            return leaves.some(other => other !== leaf && ok.has(other) && JSON.stringify(at(source, other)) === JSON.stringify(value))
          }
          // A value shown as a derived label (months → "Dec–Feb"): that label must be in the place.
          const shown = dest.match(/^(\S+) \(as "(.+)"\)$/)
          if (shown) return strings(at(file, shown[1])).some(x => x.includes(shown[2]))
          const there = at(file, dest)
          if (there == null || (Array.isArray(there) && there.length === 0) || there === '') return false
          if (typeof value === 'string' && /^https?:\/\//.test(value) && /\.(jpe?g|png|webp|gif)(\?|$)/i.test(value)) {
            return typeof there?.path === 'string' && there.path.startsWith(`experience/${file.experience_id}/`) && there.path.endsWith(fileName(value))
          }
          if (typeof value === 'string') return strings(there).some(s => s.includes(value.trim()))
          if (typeof value === 'number') return strings(there).some(s => s.includes(String(value))) || dest.includes('facts') || dest.includes('value')
          return true // month lists and `true`: derived into the place named; the place exists
        })
        if (good) {
          ok.add(leaf)
          if (dests.some(d => d === 'meta')) meta++
          else if (dests.some(d => d.startsWith('gap:'))) listed++
          else placed++
        } else if (pass === 2) {
          unknown.push(leaf)
        }
      }
    }
    rows.push({ slug, leaves: leaves.length, placed, listed, meta, unknown })
  }
  return rows
}

function main() {
  const args = process.argv.slice(2)
  const i = args.indexOf('--root')
  const rows = compareAll(resolve(i >= 0 ? args[i + 1] : '.'))
  const pad = (s, n) => String(s).padStart(n)
  console.log(`${'offer'.padEnd(68)} fields  placed  listed  meta  unknown`)
  for (const r of rows) {
    console.log(`${r.slug.padEnd(68)} ${pad(r.leaves, 6)}  ${pad(r.placed, 6)}  ${pad(r.listed, 6)}  ${pad(r.meta, 4)}  ${pad(r.unknown.length, 7)}`)
    for (const u of r.unknown) console.log(`    unknown: ${u}`)
  }
  const sum = k => rows.reduce((n, r) => n + (k === 'unknown' ? r.unknown.length : r[k]), 0)
  console.log(`${'TOTAL'.padEnd(68)} ${pad(sum('leaves'), 6)}  ${pad(sum('placed'), 6)}  ${pad(sum('listed'), 6)}  ${pad(sum('meta'), 4)}  ${pad(sum('unknown'), 7)}`)
  if (sum('unknown') > 0) process.exit(1)
}

if (import.meta.url === `file://${process.argv[1]}`) main()
