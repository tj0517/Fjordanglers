/**
 * FA-7.15 — one offer's public content (data/cms/source/<slug>.json) + its manual corrections →
 * its CMS page file, following scripts/cms-content/MAPPING.md (approved by tj 2026-12-15).
 *
 * Pure: no file or network access, no dates, no randomness — the same input gives the same output.
 * Besides the page it returns a trace (every source field → where it went: a place in the page,
 * or the gap list), the gaps, the photo plan and the page's season calendar (shared or not is
 * decided across pages by generate.mjs).
 *
 * Never: a price or a guide in a section, a placeholder for an empty field, a text cut to fit.
 * A text over its limit is placed only through a correction (corrections.json); without one it
 * goes on the gap list and stays off the page.
 */
import { createHash } from 'node:crypto'

// ─── Labels and helpers taken from today's templates (no new copy) ──────────

/** Same as src/lib/season-months.ts `seasonLabel` (the test compares both on every month set). */
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function seasonLabel(months) {
  const present = new Set(months.filter(m => Number.isInteger(m) && m >= 1 && m <= 12))
  if (present.size === 0) return null
  if (present.size === 12) return 'all year'
  const prev = m => (m === 1 ? 12 : m - 1)
  const next = m => (m === 12 ? 1 : m + 1)
  const starts = [...present].filter(m => !present.has(prev(m))).sort((a, b) => a - b)
  return starts.map(start => {
    let end = start
    while (present.has(next(end)) && next(end) !== start) end = next(end)
    return start === end ? MONTHS_SHORT[start - 1] : `${MONTHS_SHORT[start - 1]}–${MONTHS_SHORT[end - 1]}`
  }).join(', ')
}

/** offer-chips.tsx */
const GEAR_WORDS = /\b(gear|rod|rods|tackle|equipment|flies|fly)\b/i
const DAY_LENGTH_LABEL = { full_day: 'full day', half_day: 'half day', multi_day: 'multi-day' }
function lengthLabel(minDays, maxDays) {
  if (maxDays != null && maxDays > minDays) return `${minDays}–${maxDays} days`
  if (minDays === 1) return 'full day'
  return `${minDays} days`
}
const chipAnglers = n => (n === 1 ? '1 angler / guide' : `1–${n} anglers / guide`)
/** experience-price.ts anglersPerGuideLabel (the "At a glance" card). */
const cardAnglers = n => (n === 1 ? '1 angler per guide' : `1–${n} anglers per guide`)
/** offer-at-a-glance.tsx terrainText */
function terrainText(min, max) {
  if (min != null && max != null) return min === max ? `${min} km on foot` : `${min}–${max} km on foot`
  if (max != null) return `up to ${max} km on foot`
  if (min != null) return `from ${min} km on foot`
  return null
}

/** The offer's hub (`destination_hubs.slug`): Argentina and Chile are Patagonia. */
export const HUB_BY_COUNTRY = {
  Norway: 'norway', Sweden: 'sweden', Finland: 'finland', 'New Zealand': 'new-zealand', Argentina: 'patagonia', Chile: 'patagonia',
}

export const SHARED_BOOKING = 'how-booking-works'
const INQUIRY_HREF = '#zapytanie'

/** Field limits of the section schemas (packages/db/src/shared/landing/section-types.ts); the test runs every section through the schemas themselves. */
const LIMIT = {
  metaTitle: 60, metaDescription: 160, h1: 120, heroDescription: 1500, heroGallery: 12,
  fact: 60, promise: 140, sectionPhotos: 8, speciesText: 300, speciesName: 60, speciesSeason: 40,
  glanceValue: 200, glanceLabel: 40, included: 200, checklist: 160, timelineTime: 20, timelineTitle: 90, timelineText: 300,
  cardTitle: 90, cardText: 300, cardSpecies: 120, detailLabel: 40, detailText: 300, cardDetails: 4,
  infoTitle: 60, infoText: 200, infoCards: 4, monthNote: 200, faqQuestion: 200, faqAnswer: 2000, richBody: 10000,
}

// ─── Small utilities ─────────────────────────────────────────────────────────

const present = v => v != null && v !== '' && v !== false && !(Array.isArray(v) && v.length === 0)
const str = v => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const arr = v => (Array.isArray(v) ? v : [])

export function valueHash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12)
}

function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[/^\d+$/.test(k) ? Number(k) : k]), obj)
}
function setPath(obj, path, value) {
  const keys = path.split('.')
  let o = obj
  for (const k of keys.slice(0, -1)) o = o[/^\d+$/.test(k) ? Number(k) : k]
  const last = keys[keys.length - 1]
  o[/^\d+$/.test(last) ? Number(last) : last] = value
}

/**
 * Applies one page's corrections to its source. A correction names a source path, the hash of the
 * value it was written against, and the new text; a source that changed since (another hash)
 * stops the run — a correction never lands on a text it was not written for.
 */
export function applyCorrections(source, corrections) {
  const out = structuredClone(source)
  const applied = []
  for (const [path, c] of Object.entries(corrections ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    const current = getPath(out, path)
    if (current === undefined) throw new Error(`${source.slug}: correction for "${path}" — no such field in the source`)
    if (valueHash(current) !== c.sha) {
      throw new Error(`${source.slug}: correction for "${path}" was written for another text (source changed) — review it`)
    }
    setPath(out, path, c.to)
    applied.push({ path, from: current, to: c.to, why: c.why })
  }
  return { source: out, applied }
}

/**
 * Every non-empty leaf of a source: strings and numbers, `true`, and whole number arrays (month
 * lists). Objects and arrays of objects/strings are walked. The comparison script uses this to
 * prove every public field is placed or listed.
 */
export function sourceLeaves(value, path = '') {
  if (!present(value)) return []
  if (Array.isArray(value)) {
    if (value.every(v => typeof v === 'number')) return [path]
    return value.flatMap((v, i) => sourceLeaves(v, path === '' ? String(i) : `${path}.${i}`))
  }
  if (typeof value === 'object') {
    return Object.keys(value).sort().flatMap(k => sourceLeaves(value[k], path === '' ? k : `${path}.${k}`))
  }
  return [path]
}

/** Source keys that identify the offer rather than carry content. */
export const META_PATHS = /^(id|slug|page_version|offer_mode|country|content_blocks\.\d+\.section|options\.\d+\.(id|sort_order|kind))$/

/** A Storage object name safe for the `landing` path rule (photo.ts). */
function safeName(url) {
  const raw = decodeURIComponent(String(url).split('?')[0].split('/').pop() ?? 'photo')
  const cleaned = raw.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '')
  return cleaned === '' ? 'photo.jpg' : cleaned
}

// ─── The builder ─────────────────────────────────────────────────────────────

/**
 * @param {object} raw     data/cms/source/<slug>.json
 * @param {object} entry   corrections.json entry of the page: { corrections, notes }
 */
export function buildPage(raw, entry = {}) {
  const { source: s, applied } = applyCorrections(raw, entry.corrections)
  const v2 = s.page_version === 2
  const hub = HUB_BY_COUNTRY[s.country]
  if (hub == null) throw new Error(`${s.slug}: no hub for country "${s.country}"`)

  const trace = {}
  const gaps = []
  const photos = []
  const sections = []
  const to = (src, dest) => { (trace[src] ??= []).push(dest) }
  const gap = (src, kind, note) => { gaps.push({ path: src, kind, note }); to(src, `gap:${kind}`) }

  // Photos: one target per source URL, named after the file; repeated names get a prefix.
  const targetOf = new Map()
  const usedNames = new Set()
  const target = url => {
    if (!targetOf.has(url)) {
      let name = safeName(url)
      for (let i = 2; usedNames.has(name); i++) name = `${i}-${safeName(url)}`
      usedNames.add(name)
      targetOf.set(url, `experience/${s.id}/${name}`)
    }
    return targetOf.get(url)
  }
  /** Files over the bucket's 10 MiB limit, named in corrections.json from the photo dry run (tj D): never placed. */
  const oversized = new Set(entry.oversized_photos ?? [])
  const tooLarge = (url, src) => {
    if (!oversized.has(String(url).split('?')[0].split('/').pop())) return false
    photos.push({ from: url, to: `landing/${target(url)}`, alt: h1, use: 'za duże' })
    gap(src, 'photo_too_large', 'zdjęcie ponad 10 MiB — nie trafia na stronę; przekonwertować przed użyciem (tj D)')
    return true
  }
  /** Places photos up to `max`; the rest go to "do wyboru". Returns the photo list for the section. */
  const placePhotos = (list, max, use, alt, sectionIndex, field) => {
    const placed = []
    list.forEach(({ url, src }, i) => {
      if (tooLarge(url, src)) return
      const path = target(url)
      if (placed.length < max) {
        to(src, `sections.${sectionIndex}.${field}.${placed.length}`)
        photos.push({ from: url, to: `landing/${path}`, alt: alt(i), use })
        placed.push({ path, alt: alt(i), focus: '50% 50%' })
      } else {
        photos.push({ from: url, to: `landing/${path}`, alt: alt(i), use: 'do wyboru' })
        gap(src, 'photo_to_choose', `zdjęcie ponad limit sekcji (${max}) — do wyboru w panelu`)
      }
    })
    return placed
  }
  const push = (type, content, background = 'cream') => {
    sections.push({ type, visible: true, background, content })
    return sections.length - 1
  }
  const fits = (src, value, max, what) => {
    if (value.length <= max) return true
    gap(src, 'too_long', `${what}: ${value.length} > ${max} znaków, brak poprawki`)
    return false
  }

  for (const leaf of sourceLeaves(s)) if (META_PATHS.test(leaf)) to(leaf, 'meta')

  // ── Page ──
  const h1 = s.experience_name
  to('experience_name', 'page.h1')
  const metaTitle = str(s.meta_title) ?? h1
  if (str(s.meta_title) != null) to('meta_title', 'page.meta_title')
  if (metaTitle.length > LIMIT.metaTitle) gap('meta_title', 'too_long', `SEO title: ${metaTitle.length} > 60, brak poprawki`)
  const metaDescription = str(s.meta_description)
  if (metaDescription == null) gaps.push({ path: 'meta_description', kind: 'empty', note: 'brak opisu SEO (pole wymagane)' })
  else if (metaDescription.length > LIMIT.metaDescription) gap('meta_description', 'too_long', `SEO description: ${metaDescription.length} > 160, brak poprawki`)
  else to('meta_description', 'page.meta_description')
  const heroDescription = str(s.intro_text)
  if (heroDescription != null && fits('intro_text', heroDescription, LIMIT.heroDescription, 'hero')) to('intro_text', 'page.hero_description')

  const galleryUrls = []
  if (str(s.hero_image_url) != null) galleryUrls.push({ url: s.hero_image_url, src: 'hero_image_url' })
  arr(s.gallery_image_urls).forEach((url, i) => {
    if (galleryUrls.some(g => g.url === url)) to(`gallery_image_urls.${i}`, 'page.hero_gallery (= hero_image_url)')
    else galleryUrls.push({ url, src: `gallery_image_urls.${i}` })
  })
  const heroGallery = []
  galleryUrls.filter(({ url, src }) => !tooLarge(url, src)).forEach(({ url, src }, i) => {
    const path = target(url)
    const alt = `${h1} — photo ${i + 1}`
    if (heroGallery.length < LIMIT.heroGallery) {
      to(src, `page.hero_gallery.${heroGallery.length}`)
      photos.push({ from: url, to: `landing/${path}`, alt, use: 'hero_gallery' })
      heroGallery.push({ path, alt, focus: '50% 50%' })
    } else {
      photos.push({ from: url, to: `landing/${path}`, alt, use: 'do wyboru' })
      gap(src, 'photo_to_choose', 'galeria hero ponad 12 — do wyboru w panelu')
    }
  })
  if (str(s.og_image_url) != null) {
    gap('og_image_url', 'no_field', /^https?:\/\//.test(s.og_image_url)
      ? 'obraz OG: strona CMS nie ma osobnego pola (OG = pierwsze zdjęcie galerii)'
      : 'obraz OG to ścieżka strony, nie zdjęcie — strona CMS nie ma tego pola')
  }

  const page = {
    meta_title: metaTitle.length <= LIMIT.metaTitle ? metaTitle : null,
    meta_description: metaDescription != null && metaDescription.length <= LIMIT.metaDescription ? metaDescription : null,
    h1,
    hero_description: heroDescription != null && heroDescription.length <= LIMIT.heroDescription ? heroDescription : null,
    hero_gallery: heroGallery,
    cta_label: v2 && s.offer_mode === 'custom' ? 'Plan your trip' : 'Check availability',
    cta_href: INQUIRY_HREF,
    cta2_label: null,
    cta2_href: null,
    back_href: `/${hub}`,
    hero_style: 'gallery',
    visible: false,
  }

  // ── 1. offer_summary: today's v2 chips and lines; no price (read from the offer at render) ──
  {
    const hf = s.hero_facts ?? {}
    const facts = []
    const idx = sections.length
    const fact = (value, srcs) => {
      if (value == null || value === '') return
      if (value.length > LIMIT.fact) { srcs.forEach(src => gap(src, 'too_long', `fakt: ${value.length} > 60`)); return }
      srcs.forEach(src => to(src, `sections.${idx}.content.items.0.facts.${facts.length}`))
      facts.push(value)
    }
    fact(str(hf.location) ?? str(s.region), [str(hf.location) != null ? 'hero_facts.location' : 'region'])
    if (str(hf.location) != null && str(s.region) != null) gap('region', 'no_field', `region („${s.region}”) — dziś w linii lokalizacji i okruszkach; chip pokazuje hero_facts.location, hero CMS nie ma linii lokalizacji`)
    if (v2) {
      if (str(hf.day_length) != null && DAY_LENGTH_LABEL[hf.day_length] != null) fact(DAY_LENGTH_LABEL[hf.day_length], ['hero_facts.day_length'])
      else if (s.min_days != null) fact(lengthLabel(s.min_days, s.max_days), ['min_days', ...(s.max_days != null ? ['max_days'] : [])])
      if (str(hf.group_size) != null) {
        fact(hf.group_size, ['hero_facts.group_size'])
        if (s.max_anglers_per_guide != null) to('max_anglers_per_guide', 'overridden by hero_facts.group_size (as today)')
      }
      else if (s.max_anglers_per_guide != null) fact(chipAnglers(s.max_anglers_per_guide), ['max_anglers_per_guide'])
    }
    const months = seasonLabel(arr(s.season_months))
    if (str(hf.season) != null) fact(hf.season, ['hero_facts.season'])
    else if (months != null) fact(`season ${months}`, ['season_months'])
    const gear = typeof hf.gear_included === 'boolean' ? hf.gear_included : arr(s.includes).some(x => GEAR_WORDS.test(x))
    if (typeof hf.gear_included === 'boolean') to('hero_facts.gear_included', `sections.${idx}.content.items.0.facts`)
    if (gear) facts.push('gear included')
    const promises = []
    if (v2) {
      promises.push('Inquiry is free and non-binding', 'Deposit only after you accept the offer')
      if (s.response_sla_hours != null) { to('response_sla_hours', `sections.${idx}.content.items.0.promises.2`); promises.push(`We answer within ${s.response_sla_hours} h`) }
    }
    push('offer_summary', { photos: [], items: [{ facts, promises, price_label: null, price_from_cents: null, price_unit: null, cta_note: null, footnote: null }] })
  }

  // ── 2. About this trip: story + catches; v1 photos ──
  {
    const story = str(s.story_text)
    const catches = str(s.catches_text)
    const contentPhotos = arr(s.content_photo_urls).map((url, i) => ({ url, src: `content_photo_urls.${i}` }))
    const viewPhotos = arr(s.views_image_urls).map((url, i) => ({ url, src: `views_image_urls.${i}` }))
    if (story != null || catches != null || contentPhotos.length + viewPhotos.length > 0) {
      const idx = sections.length
      const parts = []
      if (story != null) { parts.push(story); to('story_text', `sections.${idx}.content.body`) }
      if (catches != null) { parts.push(`**What anglers catch here**\n\n${catches}`); to('catches_text', `sections.${idx}.content.body`) }
      const content = { eyebrow: 'The trip', heading: 'About this trip', subtitle: null, body: parts.join('\n\n'), photos: [], items: [] }
      push('rich_text', content)
      content.photos = placePhotos([...contentPhotos, ...viewPhotos], LIMIT.sectionPhotos, 'section:rich_text About this trip', i => `${h1} — photo ${i + 1}`, idx, 'content.photos')
      if (content.body === '') gaps.push({ path: 'story_text', kind: 'empty', note: 'sekcja „About this trip” ma zdjęcia, ale nie ma tekstu — sekcja wymaga tekstu' })
    }
  }

  // ── 3. Content blocks: waters / programs (v1: one group, as drawn today) ──
  {
    const blocks = arr(s.content_blocks).map((b, i) => ({ ...b, i }))
    const groups = v2
      ? [['Waters', blocks.filter(b => b.section === 'waters')], ['Programs', blocks.filter(b => b.section !== 'waters')]]
      : [[null, blocks]]
    for (const [eyebrow, list] of groups) {
      if (list.length === 0) continue
      const idx = sections.length
      const body = []
      const pics = []
      for (const b of list) {
        const head = str(b.headline)
        const text = str(b.text)
        if (head != null) { body.push(`### ${head}`); to(`content_blocks.${b.i}.headline`, `sections.${idx}.content.body`) }
        if (text != null) { body.push(text); to(`content_blocks.${b.i}.text`, `sections.${idx}.content.body`) }
        if (str(b.section) != null) to(`content_blocks.${b.i}.section`, `sections.${idx}.content.eyebrow`)
        if (str(b.image_url) != null) pics.push({ url: b.image_url, src: `content_blocks.${b.i}.image_url`, alt: head ?? h1 })
        arr(b.image_urls).forEach((url, j) => {
          if (url === b.image_url) to(`content_blocks.${b.i}.image_urls.${j}`, 'photo (= image_url)')
          else pics.push({ url, src: `content_blocks.${b.i}.image_urls.${j}`, alt: head ?? h1 })
        })
      }
      if (body.length === 0) { list.forEach(b => gap(`content_blocks.${b.i}`, 'empty', 'blok bez tekstu')); continue }
      const content = { eyebrow, heading: null, subtitle: null, body: body.join('\n\n'), photos: [], items: [] }
      push('rich_text', content)
      content.photos = placePhotos(pics, LIMIT.sectionPhotos, `section:rich_text ${eyebrow ?? 'content blocks'}`, i => pics[i].alt, idx, 'content.photos')
    }
  }

  // ── 4. species_cards ──
  {
    const species = arr(s.species_details)
    if (species.length > 0) {
      const idx = sections.length
      const items = []
      const content = { heading: 'What you fish for', photos: [], items }
      push('species_cards', content)
      species.forEach((sp, i) => {
        const name = str(sp.name)
        if (name == null) { gap(`species_details.${i}`, 'empty', 'gatunek bez nazwy'); return }
        const k = items.length
        const item = { name, season: null, text: null, photos: [] }
        to(`species_details.${i}.name`, `sections.${idx}.content.items.${k}.name`)
        const season = seasonLabel(arr(sp.season_months))
        if (season != null) {
          if (season.length <= LIMIT.speciesSeason) { item.season = season; to(`species_details.${i}.season_months`, `sections.${idx}.content.items.${k}.season`) }
          else gap(`species_details.${i}.season_months`, 'too_long', `sezon gatunku: „${season}” > 40`)
        }
        const text = str(sp.description)
        if (text != null && fits(`species_details.${i}.description`, text, LIMIT.speciesText, 'opis gatunku')) { item.text = text; to(`species_details.${i}.description`, `sections.${idx}.content.items.${k}.text`) }
        if (str(sp.avg_size_text) != null) gap(`species_details.${i}.avg_size_text`, 'no_field', `średni rozmiar („${sp.avg_size_text}”) — karta gatunku nie ma tego pola`)
        const pics = []
        if (str(sp.image_url) != null) pics.push({ url: sp.image_url, src: `species_details.${i}.image_url` })
        arr(sp.image_urls).forEach((url, j) => {
          if (url === sp.image_url) to(`species_details.${i}.image_urls.${j}`, 'photo (= image_url)')
          else pics.push({ url, src: `species_details.${i}.image_urls.${j}` })
        })
        item.photos = placePhotos(pics, LIMIT.sectionPhotos, 'section:species_cards', () => name, idx, `content.items.${k}.photos`)
        items.push(item)
      })
      if (items.length === 0) sections.pop()
    }
  }

  // ── 5. fact_grid "At a glance" ──
  {
    const idx = sections.length
    const items = []
    const card = (label, value, icon, srcs) => {
      if (value == null || value === '') return
      if (value.length > LIMIT.glanceValue) { srcs.forEach(src => gap(src, 'too_long', `„${label}”: ${value.length} > 200, brak poprawki`)); return }
      srcs.forEach(src => to(src, `sections.${idx}.content.items.${items.length}.value`))
      items.push({ label, value, icon })
    }
    const join = (key) => arr(s[key]).map((x, i) => ({ x: str(x), i })).filter(o => o.x != null)
    const tech = join('technique')
    card('Techniques', tech.map(o => o.x).join(', '), 'rod', tech.map(o => `technique.${o.i}`))
    const env = join('environment')
    card('Waters', env.map(o => o.x).join(', '), 'pin', env.map(o => `environment.${o.i}`))
    if (!v2) {
      const ts = join('target_species')
      card('Target species', ts.map(o => o.x).join(', '), 'fish', ts.map(o => `target_species.${o.i}`))
      const level = [str(s.difficulty), str(s.physical_effort) != null ? `${s.physical_effort} effort` : null, s.non_angler_friendly === true ? 'Family-friendly' : null].filter(Boolean)
      card('Level', level.join(' · '), 'level', [
        ...(str(s.difficulty) != null ? ['difficulty'] : []), ...(str(s.physical_effort) != null ? ['physical_effort'] : []), ...(s.non_angler_friendly === true ? ['non_angler_friendly'] : []),
      ])
    }
    const hf = s.hero_facts ?? {}
    if (str(hf.start_pickup) != null) {
      card('Start and pick-up', hf.start_pickup, 'pin', ['hero_facts.start_pickup'])
      for (const k of ['meeting_point_name', 'meeting_point_description']) if (str(s[k]) != null) to(k, 'overridden by hero_facts.start_pickup (as today)')
    } else {
      const parts = ['meeting_point_name', 'meeting_point_description'].filter(k => str(s[k]) != null)
      card('Start and pick-up', parts.map(k => s[k].trim()).join(' — '), 'pin', parts)
    }
    if (v2) {
      if (str(hf.group_size) != null) card('Group size', hf.group_size, 'group', [])
      else if (s.max_anglers_per_guide != null) card('Group size', cardAnglers(s.max_anglers_per_guide), 'group', [])
      const terrain = terrainText(s.walking_km_min, s.walking_km_max)
      card('Terrain', terrain, 'level', ['walking_km_min', 'walking_km_max'].filter(k => s[k] != null))
    }
    if (items.length > 0) push('fact_grid', { eyebrow: 'The essentials', heading: 'At a glance', photos: [], items }, 'grain')
  }

  // ── 6. included ──
  {
    const idx = sections.length
    const items = []
    const line = (kind, text, src) => {
      if (!fits(src, text, LIMIT.included, kind === 'included' ? 'Included' : 'Not included')) return
      to(src, `sections.${idx}.content.items.${items.length}.text`)
      items.push({ kind, text })
    }
    arr(s.includes).forEach((x, i) => str(x) != null && line('included', x.trim(), `includes.${i}`))
    arr(s.excludes).forEach((x, i) => str(x) != null && line('not_included', x.trim(), `excludes.${i}`))
    if (s.license_required === true) {
      const price = str(s.license_price_text)
      to('license_required', `sections.${idx}.content.items.${items.length}.text`)
      line('not_included', `Fishing licence — you buy it yourself online${price != null ? ` (${price})` : ''}`, price != null ? 'license_price_text' : 'license_required')
    } else if (str(s.license_price_text) != null) {
      gap('license_price_text', 'no_field', 'cena licencji przy licencji niewymaganej — dziś też niewidoczna')
    }
    arr(s.license_links).forEach((l, i) => {
      for (const k of Object.keys(l ?? {}).sort()) if (present(l[k])) gap(`license_links.${i}.${k}`, 'no_field', 'link do licencji — lista „Included” nie ma pola na link')
    })
    if (str(s.tip_guidance_text) != null) line('not_included', `Tip for the guide — ${s.tip_guidance_text.trim()}`, 'tip_guidance_text')
    if (items.length > 0) push('included', { eyebrow: "What's covered", heading: 'Included / Not included', photos: [], items })
  }

  // ── 7. checklist ──
  {
    const idx = sections.length
    const items = []
    arr(s.what_to_bring).forEach((x, i) => {
      const t = str(x)
      if (t == null || !fits(`what_to_bring.${i}`, t, LIMIT.checklist, 'What to bring')) return
      to(`what_to_bring.${i}`, `sections.${idx}.content.items.${items.length}`)
      items.push(t)
    })
    if (items.length > 0) push('checklist', { eyebrow: 'Packing', heading: 'What to bring', photos: [], items }, 'grain')
  }

  // ── 8. timeline (v2 fixed offers; the export already dropped the rest) ──
  {
    const idx = sections.length
    const items = []
    arr(s.day_schedule).forEach((d, i) => {
      const title = str(d.title)
      if (title == null) { gap(`day_schedule.${i}`, 'empty', 'krok dnia bez tytułu'); return }
      if (!fits(`day_schedule.${i}.title`, title, LIMIT.timelineTitle, 'tytuł kroku dnia')) {
        for (const k of ['time', 'description']) if (str(d[k]) != null) gap(`day_schedule.${i}.${k}`, 'too_long', 'krok dnia pominięty (za długi tytuł)')
        return
      }
      const k = items.length
      const time = str(d.time)
      const text = str(d.description)
      const item = { time: null, title, text: null }
      to(`day_schedule.${i}.title`, `sections.${idx}.content.items.${k}.title`)
      if (time != null && fits(`day_schedule.${i}.time`, time, LIMIT.timelineTime, 'czas kroku')) { item.time = time; to(`day_schedule.${i}.time`, `sections.${idx}.content.items.${k}.time`) }
      if (text != null && fits(`day_schedule.${i}.description`, text, LIMIT.timelineText, 'opis kroku')) { item.text = text; to(`day_schedule.${i}.description`, `sections.${idx}.content.items.${k}.text`) }
      items.push(item)
    })
    if (items.length > 0) push('timeline', { eyebrow: 'On the water', heading: 'The day', photos: [], items }, 'grain')
  }

  // ── 9. trip_cards: v1 options (no price — tj A) ──
  {
    const options = arr(s.options)
    if (options.length > 0) {
      const idx = sections.length
      const items = []
      const content = { eyebrow: null, heading: null, subtitle: null, photos: [], items }
      push('trip_cards', content)
      options.forEach((o, n) => {
        const P = `options.${n}`
        const title = str(o.label)
        if (title == null || !fits(`${P}.label`, title ?? '', LIMIT.cardTitle, 'nazwa opcji')) return
        const k = items.length
        const at = f => `sections.${idx}.content.items.${k}.${f}`
        const item = { title, text: null, photo: null, tags: [], species: null, price_from_cents: null, price_unit: null, guide_id: null, offer_id: s.id, link_href: null, cta_label: null, photos: [], details: [], ask_label: null }
        to(`${P}.label`, at('title'))
        const text = str(o.description)
        if (text != null && fits(`${P}.description`, text, LIMIT.cardText, 'opis opcji')) { item.text = text; to(`${P}.description`, at('text')) }
        const sp = arr(o.target_species).map((x, i) => ({ x: str(x), i })).filter(e => e.x != null)
        const spText = sp.map(e => e.x).join(', ')
        if (spText !== '' && fits(`${P}.target_species`, spText, LIMIT.cardSpecies, 'gatunki opcji')) sp.forEach(e => to(`${P}.target_species.${e.i}`, at('species')))
        if (spText !== '' && spText.length <= LIMIT.cardSpecies) item.species = spText
        // Pop-up points, in v1's order; at most four.
        const details = []
        const detail = (label, value, srcs) => { if (value != null && value !== '') details.push({ label, value, srcs }) }
        detail('What you can catch', str(o.catches_text), [`${P}.catches_text`])
        const list = key => arr(o[key]).map((x, i) => ({ x: str(x), i })).filter(e => e.x != null)
        const inc = list('includes'); detail("What's included", inc.map(e => e.x).join(' · '), inc.map(e => `${P}.includes.${e.i}`))
        const exc = list('excludes'); detail('Not included', exc.map(e => e.x).join(' · '), exc.map(e => `${P}.excludes.${e.i}`))
        const wtb = list('what_to_bring'); detail('What to bring', wtb.map(e => e.x).join(' · '), wtb.map(e => `${P}.what_to_bring.${e.i}`))
        arr(o.boats).forEach((b, i) => detail(str(b.heading) ?? 'The boat', str(b.description), [`${P}.boats.${i}.description`, ...(str(b.heading) != null ? [`${P}.boats.${i}.heading`] : [])]))
        const mp = ['meeting_point_name', 'meeting_point_description'].filter(key => str(o[key]) != null)
        detail('Location', mp.map(key => o[key].trim()).join(' — '), mp.map(key => `${P}.${key}`))
        arr(o.content_blocks).forEach((b, i) => detail(str(b.headline) ?? 'More', str(b.text), [`${P}.content_blocks.${i}.text`, ...(str(b.headline) != null ? [`${P}.content_blocks.${i}.headline`] : [])]))
        for (const d of details) {
          if (item.details.length >= LIMIT.cardDetails) { d.srcs.forEach(src => gap(src, 'no_room', `opcja „${title}”: punkt „${d.label}” — karta ma miejsce na 4 punkty`)); continue }
          if (d.label.length > LIMIT.detailLabel) { d.srcs.forEach(src => gap(src, 'too_long', `etykieta punktu „${d.label}” > 40`)); continue }
          if (d.value.length > LIMIT.detailText) { d.srcs.forEach(src => gap(src, 'too_long', `opcja „${title}”, „${d.label}”: ${d.value.length} > 300, brak poprawki`)); continue }
          d.srcs.forEach(src => to(src, at(`details.${item.details.length}`)))
          item.details.push({ label: d.label, text: d.value })
        }
        for (const key of ['season_months', 'peak_months']) if (arr(o[key]).length > 0) gap(`${P}.${key}`, 'no_field', `sezon opcji „${title}” — karta nie ma pola sezonu`)
        if (arr(o.special_attractions).length > 0) arr(o.special_attractions).forEach((_, i) => gap(`${P}.special_attractions.${i}`, 'no_field', 'atrakcja opcji — karta nie ma pola'))
        for (const key of ['duration_days_min', 'duration_days_max']) if (o[key] != null) gap(`${P}.${key}`, 'no_field', `długość opcji „${title}” — karta nie ma pola`)
        if (arr(o.sample_itinerary).length > 0) gap(`${P}.sample_itinerary`, 'no_field', 'plan dni opcji — karta nie ma pola')
        const pics = []
        arr(o.boats).forEach((b, i) => str(b.image_url) != null && pics.push({ url: b.image_url, src: `${P}.boats.${i}.image_url` }))
        arr(o.content_blocks).forEach((b, i) => {
          if (str(b.image_url) != null) pics.push({ url: b.image_url, src: `${P}.content_blocks.${i}.image_url` })
          arr(b.image_urls).forEach((url, j) => (url === b.image_url ? to(`${P}.content_blocks.${i}.image_urls.${j}`, 'photo (= image_url)') : pics.push({ url, src: `${P}.content_blocks.${i}.image_urls.${j}` })))
        })
        item.photos = placePhotos(pics, LIMIT.sectionPhotos, 'section:trip_cards', () => title, idx, `content.items.${k}.photos`)
        items.push(item)
      })
      if (items.length === 0) sections.pop()
    }
  }

  // ── 10. v1 boat / accommodation / special attractions / rod setup ──
  for (const [key, heading] of [['boats', 'The boat'], ['accommodations', 'Accommodation']]) {
    const list = arr(s[key])
    if (list.length === 0) continue
    const idx = sections.length
    const body = []
    const pics = []
    list.forEach((b, i) => {
      if (str(b.heading) != null) { body.push(`### ${b.heading.trim()}`); to(`${key}.${i}.heading`, `sections.${idx}.content.body`) }
      if (str(b.description) != null) { body.push(b.description.trim()); to(`${key}.${i}.description`, `sections.${idx}.content.body`) }
      if (str(b.image_url) != null) pics.push({ url: b.image_url, src: `${key}.${i}.image_url` })
    })
    if (body.length === 0) { list.forEach((_, i) => gap(`${key}.${i}`, 'empty', 'bez tekstu')); continue }
    const content = { eyebrow: null, heading, subtitle: null, body: body.join('\n\n'), photos: [], items: [] }
    push('rich_text', content)
    content.photos = placePhotos(pics, LIMIT.sectionPhotos, `section:rich_text ${heading}`, () => heading, idx, 'content.photos')
  }
  arr(s.special_attractions).forEach((a, i) => {
    for (const k of Object.keys(a ?? {}).sort()) if (present(a[k])) gap(`special_attractions.${i}.${k}`, 'no_field', 'atrakcja (v1) — do decyzji przy przeglądzie')
  })
  if (str(s.rod_setup) != null) {
    const idx = push('rich_text', { eyebrow: null, heading: 'Rod setup & recommended gear', subtitle: null, body: s.rod_setup.trim(), photos: [], items: [] })
    to('rod_setup', `sections.${idx}.content.body`)
  }

  // ── 11. guides: the place only (tj 2026-12-15) ──
  push('guide_portraits', { eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [] }, 'grain')

  // ── 12. How booking works: the shared section (tj C) ──
  sections.push({ type: 'step_cards', shared: SHARED_BOOKING, visible: true, background: 'cream' })
  if (str(s.offer_eta_text) != null) gap('offer_eta_text', 'no_field', `czas na ofertę („${s.offer_eta_text}”) — wspólna sekcja nie ma pola per oferta`)

  // ── 13. offer_prices: text only; rows read from the offer at render ──
  {
    const body = str(s.weather_policy_text)
    const idx = push('offer_prices', { eyebrow: 'Money', heading: 'Price', body })
    if (body != null) to('weather_policy_text', `sections.${idx}.content.body`)
  }

  // ── 13b. testimonial: the hub country's active testimonial at render, nothing when there is none
  // (tj 2026-12-16, FA-7.16 decision 3A). The Iceland pages' texts; no content of its own.
  push('testimonial', { eyebrow: 'Reviews', heading: 'What anglers said', photos: [], items: [] })

  // ── 14. where_when + the season calendar, then the season periods' texts ──
  let calendar = null
  {
    const months = [...new Set(arr(s.season_months))].sort((a, b) => a - b)
    const peak = new Set(arr(s.peak_months))
    if (months.length > 0) {
      // Traces into the calendar count only if the calendar is made (a page whose species all lack months has none).
      const calTo = []
      const cto = (from, dest) => calTo.push([from, dest])
      cto('season_months', 'calendar.months')
      const notes = new Map()
      arr(s.season_periods).forEach((p, i) => {
        const title = str(p.title)
        if (title == null) return
        arr(p.months).forEach(m => notes.set(m, notes.has(m) ? `${notes.get(m)} · ${title}` : title))
        cto(`season_periods.${i}.title`, 'calendar.months.note')
        if (arr(p.months).length > 0) cto(`season_periods.${i}.months`, 'calendar.months.note')
      })
      let pagePeakUsed = false
      const species = arr(s.species_details).flatMap((sp, i) => {
        const name = str(sp.name)
        if (name == null) return []
        const own = [...new Set(arr(sp.season_months))].sort((a, b) => a - b)
        const ownPeak = [...new Set(arr(sp.peak_months))].sort((a, b) => a - b)
        // No months of its own: the offer's season would be a guess (tj 2026-12-15) — off the calendar; its species card stays.
        if (own.length === 0) {
          gap(`species_details.${i}.season_months`, 'no_months', `gatunek „${name}” bez własnych miesięcy — poza kalendarzem (sezon całej oferty byłby zgadywaniem); karta gatunku zostaje`)
          if (ownPeak.length > 0) gap(`species_details.${i}.peak_months`, 'no_months', `szczyt gatunku „${name}” bez jego miesięcy — poza kalendarzem`)
          return []
        }
        // Its own peak wins (tj 2026-12-15); without one, today's rule: the offer's peak within the species' months.
        const best = ownPeak.length > 0 ? ownPeak : own.filter(m => peak.has(m))
        if (ownPeak.length === 0 && best.length > 0) pagePeakUsed = true
        if (ownPeak.length > 0) cto(`species_details.${i}.peak_months`, `calendar.species.${name}.best_months`)
        const good = own.filter(m => !best.includes(m))
        const url = [sp.image_url, ...arr(sp.image_urls)].find(u => str(u) != null && !oversized.has(String(u).split('/').pop())) ?? null
        return [{ name, photo_from: url, best_months: best, good_months: good, notes: [] }]
      })
      if (peak.size > 0 && species.length > 0) {
        if (pagePeakUsed) cto('peak_months', 'calendar.species.best_months')
        else gap('peak_months', 'no_months', 'szczyt oferty nie trafia do kalendarza: każdy gatunek w kalendarzu ma własny szczyt albo nie ma swoich miesięcy')
      }
      if (species.length === 0) {
        // No species with months of its own → no calendar (tj 2026-12-15, North Island: option A).
        gap('season_months', 'no_calendar', 'brak kalendarza: żaden gatunek nie ma własnych miesięcy — miesiące oferty nie trafiają do kalendarza (zostaje fakt „season” i tekst sezonu)')
        if (peak.size > 0) gap('peak_months', 'no_calendar', 'brak kalendarza: szczyt oferty nie ma gdzie trafić')
      } else {
        for (const [from, dest] of calTo) to(from, dest)
        calendar = {
          hub,
          months: months.map(m => ({ month: m, note: notes.has(m) && notes.get(m).length <= LIMIT.monthNote ? notes.get(m) : null, link_label: null, link_href: null })),
          species,
        }
      }
    } else {
      arr(s.species_details).forEach((sp, i) => {
        if (arr(sp.peak_months).length > 0) gap(`species_details.${i}.peak_months`, 'no_months', 'szczyt gatunku — oferta nie ma miesięcy sezonu, więc nie ma kalendarza')
      })
    }
    const idx = sections.length
    const info = []
    const card = (icon, title, text, srcs) => {
      if (text == null) return
      if (info.length >= LIMIT.infoCards) { srcs.forEach(src => gap(src, 'no_room', `karta „${title}” — sekcja ma miejsce na 4 karty`)); return }
      if (!fits(srcs[0], text, LIMIT.infoText, `karta „${title}”`)) return
      srcs.forEach(src => to(src, `sections.${idx}.content.items.0.info.${info.length}.text`))
      info.push({ icon, title, text })
    }
    if (!v2) {
      const range = str(s.season_start) != null && str(s.season_end) != null ? `${s.season_start.trim()} – ${s.season_end.trim()}` : null
      if (str(s.best_months) != null) {
        card('calendar', 'Season', s.best_months.trim(), ['best_months'])
        for (const k of ['season_start', 'season_end']) if (str(s[k]) != null) gap(k, 'no_field', 'początek/koniec sezonu (v1) — kalendarz pokazuje miesiące')
      } else if (range != null) card('calendar', 'Season', range, ['season_start', 'season_end'])
    }
    card('pin', 'Nearest airport', str(s.nearest_airport), ['nearest_airport'])
    const lodging = arr(s.suggested_lodging).map((l, i) => ({ name: str(l?.name), i, l })).filter(o => o.name != null)
    if (lodging.length > 0) {
      card('pin', 'Where to stay', lodging.map(o => o.name).join(', '), lodging.map(o => `suggested_lodging.${o.i}.name`))
      lodging.forEach(o => {
        if (str(o.l.url) != null) gap(`suggested_lodging.${o.i}.url`, 'no_field', `link noclegu „${o.name}” — karta nie ma pola na link`)
        if (str(o.l.note) != null) gap(`suggested_lodging.${o.i}.note`, 'no_field', `notatka noclegu „${o.name}” — karta nie ma pola`)
      })
    }
    for (const k of ['location_lat', 'location_lng']) if (s[k] != null) gap(k, 'no_field', 'punkt na mapie — nie ma typu sekcji z mapą')
    if (calendar != null || info.length > 0) {
      push('where_when', { eyebrow: 'Getting there', heading: 'Where it is, and when', subtitle: null, photos: [], items: [{ info, initial_month: null }] })
    }
    const periods = arr(s.season_periods).map((p, i) => ({ p, i })).filter(o => str(o.p.title) != null || str(o.p.text) != null)
    const withText = periods.filter(o => str(o.p.text) != null)
    if (withText.length > 0) {
      const pIdx = sections.length
      const body = withText.map(({ p, i }) => {
        to(`season_periods.${i}.text`, `sections.${pIdx}.content.body`)
        const label = seasonLabel(arr(p.months))
        if (str(p.title) != null) to(`season_periods.${i}.title`, `sections.${pIdx}.content.body`)
        if (label != null) to(`season_periods.${i}.months`, `sections.${pIdx}.content.body (as "${label}")`)
        const head = [str(p.title) != null ? `**${p.title.trim()}**` : null, label].filter(Boolean).join(' · ')
        return head === '' ? p.text.trim() : `${head}\n\n${p.text.trim()}`
      }).join('\n\n')
      push('rich_text', { eyebrow: null, heading: null, subtitle: null, body, photos: [], items: [] })
    }
    periods.filter(o => str(o.p.text) == null && str(o.p.title) != null && calendar == null).forEach(o => gap(`season_periods.${o.i}.title`, 'no_field', 'okres sezonu bez kalendarza'))
  }

  // ── 15. faq ──
  {
    const idx = sections.length
    const items = []
    arr(s.faq).forEach((f, i) => {
      const q = str(f.question)
      const a = str(f.answer)
      if (q == null || a == null) { for (const k of ['question', 'answer']) if (str(f[k]) != null) gap(`faq.${i}.${k}`, 'empty', 'pytanie bez odpowiedzi (lub odwrotnie) — dziś też niewidoczne'); return }
      if (!fits(`faq.${i}.question`, q, LIMIT.faqQuestion, 'pytanie') || !fits(`faq.${i}.answer`, a, LIMIT.faqAnswer, 'odpowiedź')) return
      to(`faq.${i}.question`, `sections.${idx}.content.items.${items.length}.question`)
      to(`faq.${i}.answer`, `sections.${idx}.content.items.${items.length}.answer`)
      items.push({ question: q, answer: a })
    })
    if (items.length > 0) push('faq', { eyebrow: 'Good to know', heading: 'Questions anglers ask', subtitle: null, photos: [], items }, 'grain')
    else gaps.push({ path: 'faq', kind: 'empty', note: 'brak FAQ — nie wymyślamy pytań (sekcja pominięta)' })
  }

  // ── 16. inquiry form: pinned to the offer by FA-7.13 ──
  push('inquiry_form', { eyebrow: null, heading: null, subtitle: null, photos: [], items: [] })

  // Lost with the switch (tj 2026-12-15): guide data is not copied — field names only.
  const lost = v2
    ? ['bio przewodnika', 'lata doświadczenia', 'języki („Guide speaks” w „At a glance”)', 'ocena i liczba opinii Google', 'link do profilu Google', 'stowarzyszenie (association)', 'czas odpowiedzi przewodnika']
    : ['pełne imię i nazwisko (nowa strona: tylko imię)', 'ocena i liczba opinii', 'miasto i kraj (flaga)', 'lata doświadczenia', 'języki', 'tagline / bio', 'specjalizacje (gatunki)']

  const file = {
    slug: s.slug,
    experience_id: s.id,
    hub,
    page_version_today: s.page_version,
    page,
    season_calendar: null,
    sections,
  }
  return { file, trace, gaps, photos, calendar, applied, lost, notes: entry.notes ?? [] }
}
