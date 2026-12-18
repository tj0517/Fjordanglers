#!/usr/bin/env node
/**
 * FA-7.15 — generates the CMS content of the 19 experience pages from the export.
 *
 *   node scripts/cms-content/generate.mjs [--root .]
 *
 * In:  data/cms/source/<slug>.json (export-source.mjs), data/cms/corrections.json (by hand),
 *      data/cms/shared/how-booking-works.json (by hand, the Iceland text — tj C).
 * Out: data/cms/experiences/<slug>.json   the page: page fields + sections (shared = reference)
 *      data/cms/calendars/<key>.json       season calendars, one per distinct set (shared by pages only when equal)
 *      data/cms/review/<slug>.json         gaps, applied corrections, price hits, trace (for compare.mjs)
 *      data/cms/photo-plan.json            every photo: from, to, alt, use
 *      docs/ops/cms-przeglad-experience.md the review list for Krzychu (Polish)
 *
 * Deterministic: re-running gives byte-identical files. Corrections live in their own file and are
 * applied on every run, so they are never lost; a correction whose source text changed stops the run.
 * In the review doc, each page's "Podgląd:" and "Zaakceptowane:" lines are kept as they are.
 * No network, no database.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { applyCorrections, buildPage, SHARED_BOOKING, sourceLeaves, valueHash } from './build.mjs'

const json = v => `${JSON.stringify(v, null, 2)}\n`
const readJson = p => JSON.parse(readFileSync(p, 'utf8'))

/** Amounts with a currency in free text (tj 2026-12-15: listed, not changed). */
const PRICE_RE = /(?:[€$£]\s?\d[\d\s.,]*\d|\d[\d.,]*\s?(?:[€$£]|kr\b|NOK\b|SEK\b|EUR\b|USD\b|NZD\b|ISK\b|CLP\b|ARS\b|DKK\b|euros?\b|dollars?\b)|(?:NOK|SEK|EUR|USD|NZD|ISK|CLP|ARS|DKK)\s?\d[\d\s.,]*\d?)/gi

export function priceHits(source) {
  const hits = []
  for (const path of sourceLeaves(source)) {
    if (/^(id|slug)$|url|image|_months$/.test(path)) continue
    const value = path.split('.').reduce((o, k) => o?.[/^\d+$/.test(k) ? Number(k) : k], source)
    if (typeof value !== 'string') continue
    for (const m of value.matchAll(PRICE_RE)) {
      const from = Math.max(0, m.index - 40)
      hits.push({ path, match: m[0].trim(), context: value.slice(from, m.index + m[0].length + 40).replace(/\s+/g, ' ').trim() })
    }
  }
  return hits
}

/** editor.ts hubCalendarPhotoFolder (the test checks they agree). */
const LANDING_HUB_FOLDER = hub => `${hub}/_calendar`
const safeName = url => {
  const raw = decodeURIComponent(String(url).split('?')[0].split('/').pop() ?? 'photo')
  const cleaned = raw.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '')
  return cleaned === '' ? 'photo.jpg' : cleaned
}

export function generateAll(root) {
  const dir = p => join(root, 'data/cms', p)
  const sources = readdirSync(dir('source')).filter(f => f.endsWith('.json')).sort().map(f => readJson(join(dir('source'), f)))
  const corrections = existsSync(dir('corrections.json')) ? readJson(dir('corrections.json')) : {}
  for (const slug of Object.keys(corrections)) {
    if (!sources.some(s => s.slug === slug)) throw new Error(`corrections.json: "${slug}" is not an exported offer`)
  }
  if (!existsSync(join(dir('shared'), `${SHARED_BOOKING}.json`))) throw new Error(`missing data/cms/shared/${SHARED_BOOKING}.json`)

  const built = sources.map(src => ({
    src,
    // Amounts are listed as the page will show them: after the corrections.
    priceHits: priceHits(applyCorrections(src, corrections[src.slug]?.corrections).source),
    ...buildPage(src, corrections[src.slug]),
  }))

  // Season calendars: pages share one only when months, species and their months are equal.
  const byKey = new Map()
  for (const b of built) {
    if (b.calendar == null) continue
    const sig = valueHash({ hub: b.calendar.hub, months: b.calendar.months, species: b.calendar.species.map(sp => ({ name: sp.name, best_months: sp.best_months, good_months: sp.good_months, notes: sp.notes })) })
    if (!byKey.has(sig)) byKey.set(sig, { sig, hub: b.calendar.hub, cal: b.calendar, pages: [] })
    byKey.get(sig).pages.push(b)
  }
  const calendars = []
  const calendarPhotos = []
  for (const group of [...byKey.values()].sort((a, b) => a.pages[0].src.slug.localeCompare(b.pages[0].src.slug))) {
    const first = group.pages[0]
    const key = `${group.hub}--${first.src.slug}`
    const species = group.cal.species.map(sp => {
      let photo = null
      if (sp.photo_from != null) {
        const path = `${LANDING_HUB_FOLDER(group.hub)}/${safeName(sp.photo_from)}`
        photo = { path, alt: sp.name, focus: '50% 50%' }
        calendarPhotos.push({ from: sp.photo_from, to: `landing/${path}`, alt: sp.name, use: `calendar:${key}`, slug: first.src.slug })
      }
      return { name: sp.name, photo, best_months: sp.best_months, good_months: sp.good_months, notes: sp.notes }
    })
    const name = group.pages.length === 1 ? first.src.experience_name : `${first.src.experience_name} (+${group.pages.length - 1})`
    calendars.push({ key, hub: group.hub, name, pages: group.pages.map(p => p.src.slug), data: { months: group.cal.months, species } })
    for (const p of group.pages) p.file.season_calendar = key
  }
  // A page whose hub has other calendars: listed (months or species differ).
  for (const b of built) {
    if (b.file.season_calendar == null) continue
    const others = calendars.filter(c => c.hub === b.file.hub && c.key !== b.file.season_calendar).flatMap(c => c.pages)
    if (others.length > 0) {
      b.gaps.push({ path: 'season_months', kind: 'calendar_own', note: `własny kalendarz — miesiące lub gatunki różnią się od: ${others.join(', ')}` })
    }
  }

  const photoPlan = [
    ...built.flatMap(b => b.photos.map(p => ({ slug: b.src.slug, ...p }))),
    ...calendarPhotos,
  ]
  return { built, calendars, photoPlan }
}

// ─── The review doc (Polish) ─────────────────────────────────────────────────

const KIND_PL = {
  too_long: 'za długie', no_months: 'bez miesięcy — poza kalendarzem', no_calendar: 'bez kalendarza', no_field: 'brak pola w CMS', no_room: 'brak miejsca w sekcji', empty: 'puste',
  photo_to_choose: 'zdjęcie do wyboru', photo_too_large: 'zdjęcie za duże', calendar_own: 'kalendarz',
}

function keptLines(docPath) {
  const kept = new Map()
  if (!existsSync(docPath)) return kept
  let slug = null
  for (const line of readFileSync(docPath, 'utf8').split('\n')) {
    const h = line.match(/^## .*\(`([^`]+)`\)\s*$/)
    if (h) { slug = h[1]; continue }
    if (slug != null && /^- (Podgląd|Zaakceptowane):/.test(line)) {
      const k = line.startsWith('- Podgląd:') ? 'preview' : 'accepted'
      kept.set(`${slug}:${k}`, line)
    }
  }
  return kept
}

function reviewDoc({ built, calendars, photoPlan }, shared, kept) {
  const L = []
  L.push('# Przegląd stron experience w CMS (FA-7.15)', '')
  L.push('Lista dla Krzycha: co z dzisiejszych ofert weszło na nowe strony, co nie weszło i dlaczego, co zostało skrócone.')
  L.push('Plik generuje `cd apps/web && node scripts/cms-content/generate.mjs` — ręcznie wypełniamy tylko linie „Podgląd:” i „Zaakceptowane:”')
  L.push('(generator ich nie nadpisuje). Poprawki tekstów idą do `data/cms/corrections.json`, nie tutaj.', '')
  L.push('Zasady: puste pole = nic na stronie (bez zaślepek); cena i przewodnik nie są kopiowane do sekcji — czyta je strona z oferty;')
  L.push('teksty za długie nie są ucinane, tylko skracane ręcznie (stara i nowa wersja poniżej).', '')
  L.push('## Wspólna sekcja „How booking works” (wszystkie 19 stron)', '')
  L.push(`Tekst stron Islandii (decyzja tj C, 2026-12-15) — eyebrow „${shared.content.eyebrow}”, nagłówek „${shared.content.heading}”:`, '')
  shared.content.items.forEach((it, i) => L.push(`${i + 1}. **${it.title}** — ${it.text} _(${it.label})_`))
  L.push('', 'Względem dzisiejszej strony v2 ten tekst **nie mówi**:')
  L.push('- ile wynosi depozyt (v2: „The deposit is N% of the guide\'s price” z `fee_pct` oferty),')
  L.push('- kiedy przyjdzie oferta wg oferty (v2: `offer_eta_text`; dziś wypełnione w 3 ofertach NZ),')
  L.push('- że oferta jest ważna 72 h (v2: „the offer is valid for 72 h”),')
  L.push('- że resztę płaci się bezpośrednio przewodnikowi (v2: „The balance is paid directly to your guide.”).', '')
  L.push('## Kalendarze sezonu', '')
  for (const c of calendars) L.push(`- \`${c.key}\` — ${c.name}: ${c.pages.length === 1 ? 'jedna strona' : `wspólny dla ${c.pages.join(', ')}`}`)
  L.push('')

  for (const b of built) {
    const s = b.src
    const f = b.file
    L.push(`## ${f.page.h1} (\`${s.slug}\`)`, '')
    L.push(kept.get(`${s.slug}:preview`) ?? '- Podgląd: — (link wstawia FA-7.16)')
    L.push(kept.get(`${s.slug}:accepted`) ?? '- Zaakceptowane: nie')
    L.push(`- Dziś: v${s.page_version}${s.offer_mode ? `, ${s.offer_mode}` : ''} · hub \`/${f.hub}\` · sekcji: ${f.sections.length} · kalendarz: ${f.season_calendar ?? 'brak'}`, '')
    if (b.notes.length > 0) {
      L.push('**Uwagi i decyzje**', '')
      for (const n of b.notes) L.push(`- ${n}`)
      L.push('')
    }
    const seo = b.applied.filter(a => a.why === 'seo')
    const other = b.applied.filter(a => a.why !== 'seo')
    if (seo.length + other.length > 0) {
      L.push('**Skrócone / poprawione teksty** (stara → nowa)', '')
      L.push('| Pole | Powód | Stara | Nowa |', '|---|---|---|---|')
      const cell = t => String(t).replace(/\|/g, '\\|').replace(/\n+/g, ' ⏎ ')
      for (const a of [...seo, ...other]) {
        L.push(`| \`${a.path}\` | ${a.why === 'seo' ? 'SEO, limit' : a.why === 'name' ? 'same imiona' : a.why === 'price' ? 'cena opcji (tj A)' : a.why === 'format' ? 'znak wypunktowania (sekcja rysuje własny)' : 'limit pola'} | ${cell(a.from)} (${String(a.from).length}) | ${cell(a.to)} (${String(a.to).length}) |`)
      }
      L.push('')
    }
    const gaps = b.gaps.filter(g => g.kind !== 'photo_to_choose')
    if (gaps.length > 0) {
      L.push('**Braki — co nie weszło na stronę**', '')
      for (const g of gaps) L.push(`- \`${g.path}\` — ${KIND_PL[g.kind] ?? g.kind}: ${g.note}`)
      L.push('')
    }
    const hits = b.priceHits
    if (hits.length > 0) {
      L.push('**Kwoty w tekście** (zostają bez zmian — sprawdzić z ofertą)', '')
      for (const h of hits) L.push(`- \`${h.path}\`: **${h.match}** — „…${h.context}…”`)
      L.push('')
    }
    L.push('**Tracone przy przełączeniu** (dane przewodnika — nie kopiujemy; FA-7.13)', '')
    L.push(`- ${b.lost.join(', ')}`, '')
    const mine = photoPlan.filter(p => p.slug === s.slug)
    const choose = mine.filter(p => p.use === 'do wyboru').length
    L.push(`**Zdjęcia:** ${mine.filter(p => p.use === 'hero_gallery').length} w galerii hero, ${mine.filter(p => p.use.startsWith('section:')).length} w sekcjach, ${mine.filter(p => p.use.startsWith('calendar:')).length} w kalendarzu, ${choose} do wyboru, ${mine.filter(p => p.use === 'za duże').length} za duże (> 10 MiB).`, '')
  }
  return `${L.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`
}

function writeDir(path, files) {
  mkdirSync(path, { recursive: true })
  for (const f of readdirSync(path)) if (f.endsWith('.json')) rmSync(join(path, f))
  for (const [name, content] of files) writeFileSync(join(path, name), content)
}

function main() {
  const args = process.argv.slice(2)
  const i = args.indexOf('--root')
  const root = resolve(i >= 0 ? args[i + 1] : '.')
  const result = generateAll(root)
  const dir = p => join(root, 'data/cms', p)
  writeDir(dir('experiences'), result.built.map(b => [`${b.src.slug}.json`, json(b.file)]))
  writeDir(dir('calendars'), result.calendars.map(c => [`${c.key}.json`, json(c)]))
  writeDir(dir('review'), result.built.map(b => [`${b.src.slug}.json`, json({
    slug: b.src.slug, gaps: b.gaps, applied: b.applied.map(({ path, why, to }) => ({ path, why, to })), lost: b.lost, notes: b.notes, price_hits: b.priceHits, trace: b.trace,
  })]))
  writeFileSync(dir('photo-plan.json'), json(result.photoPlan))
  const docPath = join(root, '..', '..', 'docs/ops/cms-przeglad-experience.md')
  const shared = readJson(join(dir('shared'), `${SHARED_BOOKING}.json`))
  const doc = reviewDoc(result, shared, keptLines(docPath))
  mkdirSync(join(root, 'docs/ops'), { recursive: true })
  writeFileSync(docPath, doc)
  const gaps = result.built.reduce((n, b) => n + b.gaps.length, 0)
  console.log(`${result.built.length} pages · ${result.calendars.length} calendars · ${result.photoPlan.length} photos in plan · ${gaps} gap entries`)
}

if (import.meta.url === `file://${process.argv[1]}`) main()
