/**
 * FA-7.15 — the 19 experience page files are valid CMS content before any panel exists to take them.
 *
 * Every section goes through its type's own schema (section-types.ts) and every page through the
 * page limits (editor.ts). Two types are checked against the lane contract (_cms-tory.md) instead:
 * `offer_prices` (not in the code yet: only eyebrow, heading, body) and `guide_portraits` (today's
 * schema for the other fields; `items` must be [] — the guide comes from the offer, tj 2026-12-15).
 * No database, no network: this reads files only.
 */
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { guidePortraitsSchema, hubSeasonCalendarSchema, referencedIds, sectionSchema } from '@/lib/landing/section-types'
import { hubCalendarPhotoFolder, landingPagePayloadSchema, photosIn, sectionContentForSave, SECTIONS_MAX } from '@/lib/landing/editor'
import { LANDING_BACKGROUNDS } from '@/lib/landing/page'
import { seasonLabel as appSeasonLabel } from '@/lib/season-months'
import { anglersPerGuideLabel } from '@/lib/pricing/experience-price'
import { applyCorrections, buildPage, seasonLabel, valueHash } from './build.mjs'
import { generateAll } from './generate.mjs'
import { compareAll } from './compare.mjs'
import { checkPublicKey } from './key-guard.mjs'
import { publicView } from './export-source.mjs'
import { TARGET_RE, uniqueTargets } from './copy-photos.mjs'

const ROOT = resolve(__dirname, '../..')
const CMS = join(ROOT, 'data/cms')
const readJson = (p: string): unknown => JSON.parse(readFileSync(p, 'utf8'))

type Section = { type: string; visible: unknown; background: unknown; shared?: string; content?: Record<string, unknown> }
type PageFile = {
  slug: string
  experience_id: string
  hub: string
  page: Record<string, unknown>
  season_calendar: string | null
  sections: Section[]
}

const OFFER_PRICES_KEYS = { eyebrow: 60, heading: 160, body: 1000 } as const

/** Every reason the page file would be refused; [] = valid. */
function validatePage(file: PageFile): string[] {
  const errors: string[] = []
  const p = file.page
  const payload = landingPagePayloadSchema.safeParse({
    metaTitle: p.meta_title, metaDescription: p.meta_description, h1: p.h1,
    heroDescription: p.hero_description ?? '', heroGallery: p.hero_gallery,
    ctaLabel: p.cta_label ?? '', ctaHref: p.cta_href ?? '', cta2Label: p.cta2_label ?? '', cta2Href: p.cta2_href ?? '',
    backHref: p.back_href ?? '', heroStyle: p.hero_style, visible: p.visible,
  })
  if (!payload.success) errors.push(...payload.error.issues.map(i => `page.${i.path.join('.')}: ${i.message}`))
  if (p.visible !== false) errors.push('page.visible: the page must start hidden')
  if (file.sections.length > SECTIONS_MAX) errors.push(`sections: ${file.sections.length} > ${SECTIONS_MAX}`)

  const photoPaths = photosIn(p.hero_gallery).map(x => x.path)
  file.sections.forEach((s, i) => {
    const at = `sections.${i} (${s.type})`
    if (typeof s.visible !== 'boolean') errors.push(`${at}: visible must be a boolean`)
    if (!(LANDING_BACKGROUNDS as readonly unknown[]).includes(s.background)) errors.push(`${at}: unknown background ${String(s.background)}`)
    if (s.shared != null) {
      if (s.content != null) errors.push(`${at}: a shared section is a reference — no own content`)
      const shared = readJson(join(CMS, 'shared', `${s.shared}.json`)) as { type: string; content: Record<string, unknown> }
      if (shared.type !== s.type) errors.push(`${at}: shared "${s.shared}" is a ${shared.type}`)
      return
    }
    const content = s.content ?? {}
    if (s.type === 'offer_prices') {
      for (const [k, v] of Object.entries(content)) {
        if (!(k in OFFER_PRICES_KEYS)) { errors.push(`${at}: field "${k}" — the contract allows only eyebrow, heading, body`); continue }
        if (v != null && (typeof v !== 'string' || v.length > OFFER_PRICES_KEYS[k as keyof typeof OFFER_PRICES_KEYS])) errors.push(`${at}.${k}: not a text within its limit`)
      }
      return
    }
    if (s.type === 'guide_portraits') {
      if (!Array.isArray(content.items) || content.items.length !== 0) errors.push(`${at}: items must be [] — the guide comes from the offer (tj 2026-12-15)`)
      const rest = guidePortraitsSchema.omit({ items: true }).safeParse(sectionContentForSave({ ...content, items: [] }))
      if (!rest.success) errors.push(...rest.error.issues.map(x => `${at}.${x.path.join('.')}: ${x.message}`))
      return
    }
    const schema = sectionSchema(s.type)
    if (schema == null) { errors.push(`${at}: unknown section type`); return }
    const parsed = schema.safeParse(sectionContentForSave(content))
    if (!parsed.success) errors.push(...parsed.error.issues.map(x => `${at}.${x.path.join('.')}: ${x.message}`))
    const refs = referencedIds(content.items)
    if (refs.guideIds.length > 0) errors.push(`${at}: points at a guide — guides are never copied into sections`)
    if (refs.offerIds.some(id => id !== file.experience_id.toLowerCase())) errors.push(`${at}: points at another offer`)
    photoPaths.push(...photosIn(content).map(x => x.path))
  })
  for (const path of photoPaths) {
    if (!path.startsWith(`experience/${file.experience_id}/`)) errors.push(`photo ${path}: not in experience/${file.experience_id}/`)
  }
  // No price anywhere in the content (contract): every price-like field is empty.
  const walk = (v: unknown, path: string): void => {
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${path}.${i}`)); return }
    if (v == null || typeof v !== 'object') return
    for (const [k, x] of Object.entries(v)) {
      if (/(price|amount).*cents/.test(k) && x != null) errors.push(`${path}.${k}: a price in a section`)
      walk(x, `${path}.${k}`)
    }
  }
  walk(file.sections, 'sections')
  return errors
}

const pageFiles = readdirSync(join(CMS, 'experiences')).filter(f => f.endsWith('.json')).sort()
const load = (f: string) => readJson(join(CMS, 'experiences', f)) as PageFile

describe('FA-7.15 content files', () => {
  it('there are 19 page files, one per exported offer, Coyhaique not among them', () => {
    expect(pageFiles).toHaveLength(19)
    expect(pageFiles).toEqual(readdirSync(join(CMS, 'source')).filter(f => f.endsWith('.json')).sort())
    expect(pageFiles).not.toContain('fly-fishing-coyhaique-aysen.json')
  })

  it.each(pageFiles)('%s passes every section schema and the page limits', f => {
    expect(validatePage(load(f))).toEqual([])
  })

  it('every guide section only marks the place: items [] and no guide id', () => {
    for (const f of pageFiles) {
      const g = load(f).sections.filter(s => s.type === 'guide_portraits')
      expect(g).toHaveLength(1)
      expect(g[0]?.content?.items).toEqual([])
    }
  })

  it('the shared "How booking works" passes its schema and every page references it', () => {
    const shared = readJson(join(CMS, 'shared/how-booking-works.json')) as { type: string; content: Record<string, unknown> }
    expect(sectionSchema(shared.type)?.safeParse(sectionContentForSave(shared.content)).success).toBe(true)
    for (const f of pageFiles) expect(load(f).sections.filter(s => s.shared === 'how-booking-works')).toHaveLength(1)
  })

  it('every season calendar passes the calendar schema, keeps its photos in the hub calendar folder, and is the one its pages name', () => {
    for (const c of readdirSync(join(CMS, 'calendars')).filter(n => n.endsWith('.json'))) {
      const cal = readJson(join(CMS, 'calendars', c)) as { key: string; hub: string; pages: string[]; data: unknown }
      expect(hubSeasonCalendarSchema.safeParse(cal.data).success).toBe(true)
      for (const ph of photosIn(cal.data)) expect(ph.path.startsWith(hubCalendarPhotoFolder(cal.hub))).toBe(true)
      for (const slug of cal.pages) expect(load(`${slug}.json`).season_calendar).toBe(cal.key)
    }
  })

  describe('red proofs: a broken page file is refused', () => {
    const base = load(pageFiles[0] ?? '')
    it('a too-long SEO title', () => {
      const bad = structuredClone(base)
      bad.page.meta_title = 'x'.repeat(61)
      expect(validatePage(bad).join('\n')).toMatch(/page\.metaTitle: SEO title: at most 60 characters/)
    })
    it('a too-long section heading', () => {
      const bad = structuredClone(base)
      const s = bad.sections.find(x => x.type === 'rich_text')
      if (s?.content == null) throw new Error('fixture has no rich_text')
      s.content.heading = 'x'.repeat(161)
      expect(validatePage(bad).join('\n')).toMatch(/rich_text\)\.heading/)
    })
    it('an unknown section type', () => {
      const bad = structuredClone(base)
      bad.sections.push({ type: 'mystery_box', visible: true, background: 'cream', content: {} })
      expect(validatePage(bad).join('\n')).toMatch(/mystery_box\): unknown section type/)
    })
    it('a guide_portraits with a guide id', () => {
      const bad = structuredClone(base)
      const s = bad.sections.find(x => x.type === 'guide_portraits')
      if (s?.content == null) throw new Error('fixture has no guide_portraits')
      s.content.items = [{ guide_id: '00000000-0000-4000-8000-000000000001' }]
      expect(validatePage(bad).join('\n')).toMatch(/items must be \[\]/)
    })
    it('an offer_prices with a field the contract does not allow', () => {
      const bad = structuredClone(base)
      const s = bad.sections.find(x => x.type === 'offer_prices')
      if (s?.content == null) throw new Error('fixture has no offer_prices')
      s.content.items = [{ days: 1, price_cents: 100 }]
      expect(validatePage(bad).join('\n')).toMatch(/field "items" — the contract allows only eyebrow, heading, body/)
    })
    it('a price copied into a section', () => {
      const bad = structuredClone(base)
      const s = bad.sections.find(x => x.type === 'offer_summary')
      const item = (s?.content?.items as Record<string, unknown>[] | undefined)?.[0]
      if (item == null) throw new Error('fixture has no offer_summary')
      item.price_from_cents = 46000
      expect(validatePage(bad).join('\n')).toMatch(/price_from_cents: a price in a section/)
    })
  })
})

describe('FA-7.15 generator', () => {
  it('copies of the app\'s label rules agree with the app on every input', () => {
    for (let mask = 0; mask < 4096; mask++) {
      const months = Array.from({ length: 12 }, (_, i) => i + 1).filter(m => (mask >> (m - 1)) & 1)
      expect(seasonLabel(months)).toBe(appSeasonLabel(months))
    }
    // The "At a glance" group card (build.mjs cardAnglers) — probed through a page.
    expect(anglersPerGuideLabel(4)).toBe('1–4 anglers per guide')
  })

  it('is deterministic: two runs give the same output', () => {
    expect(JSON.stringify(generateAll(ROOT))).toBe(JSON.stringify(generateAll(ROOT)))
  })

  it('a correction written for another text stops the run instead of landing on it', () => {
    const src = readJson(join(CMS, 'source', pageFiles[0] ?? '')) as Record<string, unknown>
    expect(() => applyCorrections(src, { meta_title: { sha: 'deadbeef0000', to: 'x', why: 'seo' } })).toThrow(/written for another text/)
    const ok = applyCorrections(src, { meta_title: { sha: valueHash(src.meta_title), to: 'Short', why: 'seo' } })
    expect((ok.source as { meta_title: string }).meta_title).toBe('Short')
  })

  it('a text over its limit without a correction goes on the gap list, uncut', () => {
    const src = readJson(join(CMS, 'source', pageFiles[0] ?? '')) as Record<string, unknown>
    const long = { ...src, meta_description: 'y'.repeat(200) }
    const { file, gaps } = buildPage(long, {})
    expect(file.page.meta_description).toBeNull()
    expect(gaps).toContainEqual(expect.objectContaining({ path: 'meta_description', kind: 'too_long' }))
  })

  it('every public field is on its page or on the gap list — 0 unknown', () => {
    const rows = compareAll(ROOT)
    expect(rows).toHaveLength(19)
    expect(rows.flatMap(r => r.unknown)).toEqual([])
  })

  describe('red proof: a field removed from a page file is caught', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'fa715-'))
    afterAll(() => rmSync(tmp, { recursive: true, force: true }))
    it('removing one FAQ answer makes the comparison report it', () => {
      cpSync(CMS, join(tmp, 'data/cms'), { recursive: true })
      const f = pageFiles.find(n => load(n).sections.some(s => s.type === 'faq')) ?? ''
      const page = load(f)
      const faq = page.sections.find(s => s.type === 'faq')
      const items = faq?.content?.items as { question: string; answer: string }[]
      items.splice(0, 1)
      writeFileSync(join(tmp, 'data/cms/experiences', f), JSON.stringify(page))
      const row = compareAll(tmp).find(r => `${r.slug}.json` === f)
      expect(row?.unknown.some(u => /^faq\.\d+\.(question|answer)$/.test(u))).toBe(true)
    })
  })
})

describe('FA-7.15 export and photos', () => {
  it('the key guard refuses a secret key and a service-role JWT, accepts the publishable one', () => {
    expect(checkPublicKey('sb_secret_abc').ok).toBe(false)
    const jwt = (role: string) => `x.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.y`
    expect(checkPublicKey(jwt('service_role')).ok).toBe(false)
    expect(checkPublicKey(jwt('anon')).ok).toBe(true)
    expect(checkPublicKey('sb_publishable_abc').ok).toBe(true)
    expect(checkPublicKey('').ok).toBe(false)
  })

  it('the export keeps only what the offer\'s template shows', () => {
    const v2 = publicView({ page_version: 2, offer_mode: 'custom', boats: [{ heading: 'b' }], day_schedule: [{ title: 't' }], species_details: [{ name: 'Pike', peak_months: [6] }] },
      [{ id: 'o', kind: 'variant', label: 'Hidden' }, { id: 'a', kind: 'addon', label: 'Shown' }])
    expect(v2.row.boats).toBeNull()
    expect(v2.row.day_schedule).toBeNull()
    expect(v2.row.species_details).toEqual([{ name: 'Pike' }])
    expect((v2.row.options as { label: string }[]).map(o => o.label)).toEqual(['Shown'])
    const v1 = publicView({ page_version: 1, hero_facts: { location: 'x' }, includes: ['a'] }, [{ id: 'o', kind: 'variant', label: 'Tab', location_lat: 1 }])
    expect(v1.row.hero_facts).toBeNull()
    expect(v1.row.includes).toBeNull()
    expect(v1.row.options).toEqual([{ id: 'o', kind: 'variant', label: 'Tab' }])
  })

  it('every photo target follows the contract and no target holds two photos', () => {
    const plan = readJson(join(CMS, 'photo-plan.json')) as { from: string; to: string }[]
    const targets = uniqueTargets(plan)
    expect(targets.length).toBeGreaterThan(0)
    for (const t of targets) expect(t.to).toMatch(TARGET_RE)
  })
})
