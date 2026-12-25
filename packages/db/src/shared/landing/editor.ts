/**
 * The admin panel for pages built from sections (FA-7.02) — what a save may contain, and the pure
 * helpers the actions share. Client-safe: zod only, no client, no env.
 *
 * Limits mirror the CHECK constraints of migration 20261127000000 (landing_pages /
 * landing_sections), so a bad value is refused with a sentence next to its field instead of a
 * database error. A section's content is checked by its type's schema (section-types.ts) — the same
 * schema the page renders with.
 */
import { z } from 'zod'
import type { Json } from '../../database.types'
import { LANDING_BACKGROUNDS, LANDING_HERO_STYLES } from './page'
import { landingPhotoInputSchema } from './photo'

export const META_TITLE_MAX = 60
export const META_DESCRIPTION_MAX = 160
export const H1_MAX = 120
export const HERO_DESCRIPTION_MAX = 1500
export const HERO_GALLERY_MAX = 12
export const CTA_LABEL_MAX = 40
const CTA_HREF_MAX = 300
/** Positions are 0…999 (landing_sections_position_range); reordering stays well inside it. */
export const SECTIONS_MAX = 100

/** A value in the panel's generated forms: plain JSON. */
export type FormValue = string | number | boolean | null | FormValue[] | { [key: string]: FormValue }

/** JSON read from the database → a form value (anything that is not JSON becomes null). */
export function toFormValue(value: unknown): FormValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (Array.isArray(value)) return value.map(toFormValue)
  if (typeof value === 'object') {
    const out: { [key: string]: FormValue } = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = toFormValue(v)
    return out
  }
  return null
}

/** Field path → the first message for it, e.g. `content.items.0.title`. The form shows each under its field. */
export type FieldErrors = Record<string, string>

export function fieldErrorsOf(error: z.ZodError, prefix = ''): FieldErrors {
  const out: FieldErrors = {}
  for (const issue of error.issues) {
    const key = [prefix, ...issue.path.map(String)].filter(p => p !== '').join('.') || '(form)'
    out[key] ??= issue.message
  }
  return out
}

/** '' and whitespace-only → null: the same rule as the read (page.ts `nonEmpty`). */
function emptyToNull(value: string | null | undefined): string | null {
  return value == null || value.trim() === '' ? null : value
}

const requiredText = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label}: at most ${max} characters`)

/** CTA link — the shapes landing_pages_cta_complete allows: a site path, an anchor, or https. */
const CTA_HREF = /^(\/$|\/[^/]|#[A-Za-z0-9_-]+$|https:\/\/)/
/** Back link — what landing_pages_back_href_shape allows: a site path or https (it leaves the page, so no anchor). */
const BACK_HREF = /^(\/$|\/[^/]|https:\/\/)/

export const landingPagePayloadSchema = z.object({
  metaTitle: requiredText('SEO title', META_TITLE_MAX),
  metaDescription: requiredText('SEO description', META_DESCRIPTION_MAX),
  h1: requiredText('H1', H1_MAX),
  heroDescription: z.string().max(HERO_DESCRIPTION_MAX, `Hero description: at most ${HERO_DESCRIPTION_MAX} characters`),
  heroGallery: z.array(landingPhotoInputSchema).max(HERO_GALLERY_MAX, `At most ${HERO_GALLERY_MAX} photos`),
  ctaLabel: z.string().trim().max(CTA_LABEL_MAX, `Button text: at most ${CTA_LABEL_MAX} characters`),
  ctaHref: z.string().trim().max(CTA_HREF_MAX, `Button link: at most ${CTA_HREF_MAX} characters`),
  // FA-7.08: the second hero button — the same rules as the first (CHECK landing_pages_cta2_complete).
  // Absent = empty (a payload from before FA-7.08 sets no second button).
  cta2Label: z.string().trim().max(CTA_LABEL_MAX, `Button text: at most ${CTA_LABEL_MAX} characters`).default(''),
  cta2Href: z.string().trim().max(CTA_HREF_MAX, `Button link: at most ${CTA_HREF_MAX} characters`).default(''),
  // Design pass 4: the hero's back button (CHECK landing_pages_back_href_shape). Empty = no button.
  backHref: z.string().trim().max(CTA_HREF_MAX, `Back link: at most ${CTA_HREF_MAX} characters`).default(''),
  // Design pass 2, batch 7: the hero's look (CHECK landing_pages_hero_style_check). Absent = gallery.
  heroStyle: z.enum(LANDING_HERO_STYLES).default('gallery'),
  // Absent = as stored: in the new panel a page under a country has its own Publish button (FA-A.31).
  visible: z.boolean().optional(),
  // FA-7.24: show this page as one region card and map area on /trips. Only valid for pages in
  // TRIP_REGIONS; the write action rejects it for other pages (server-side check in landing-write.ts).
  showOnTripsMap: z.boolean().optional(),
}).superRefine((v, ctx) => {
  for (const [label, href] of [['ctaLabel', 'ctaHref'], ['cta2Label', 'cta2Href']] as const) {
    if (v[label] === '' && v[href] !== '') ctx.addIssue({ code: 'custom', path: [label], message: 'A button with a link needs its text' })
    if (v[label] !== '' && v[href] === '') ctx.addIssue({ code: 'custom', path: [href], message: 'A button needs its link' })
    if (v[href] !== '' && !CTA_HREF.test(v[href])) {
      ctx.addIssue({ code: 'custom', path: [href], message: 'Use a site path (/iceland), an anchor (#inquiry) or an https:// address' })
    }
  }
  if (v.backHref !== '' && !BACK_HREF.test(v.backHref)) {
    ctx.addIssue({ code: 'custom', path: ['backHref'], message: 'Use a site path (/iceland/trips) or an https:// address' })
  }
})

export type LandingPagePayload = z.input<typeof landingPagePayloadSchema>

/** A validated page payload → the table's columns. */
export function landingPageColumns(v: z.output<typeof landingPagePayloadSchema>) {
  return {
    meta_title: v.metaTitle,
    meta_description: v.metaDescription,
    h1: v.h1,
    hero_description: emptyToNull(v.heroDescription),
    hero_gallery: v.heroGallery.map(canonicalPhoto),
    cta_label: v.ctaLabel === '' ? null : v.ctaLabel,
    cta_href: v.ctaHref === '' ? null : v.ctaHref,
    cta2_label: v.cta2Label === '' ? null : v.cta2Label,
    cta2_href: v.cta2Href === '' ? null : v.cta2Href,
    back_href: v.backHref === '' ? null : v.backHref,
    hero_style: v.heroStyle,
  }
}

/** Only the stored keys, in a fixed order — a `url` or any other key the browser sent is not saved. */
function canonicalPhoto(p: { path: string; alt: string; focus: string }): { path: string; alt: string; focus: string } {
  return { path: p.path, alt: p.alt, focus: p.focus }
}

/** The section's common fields; its content is checked by the type's schema in the action. */
export const landingSectionPayloadSchema = z.object({
  type: z.string().min(1).max(40),
  background: z.enum(LANDING_BACKGROUNDS, 'Pick a background from the list'),
  visible: z.boolean(),
  content: z.object({
    eyebrow: z.string().nullable().optional(),
    heading: z.string().nullable().optional(),
    subtitle: z.string().nullable().optional(),
    body: z.string().nullable().optional(),
    photos: z.unknown().optional(),
    items: z.unknown().optional(),
    form_texts: z.unknown().optional(),
  }),
})

export type LandingSectionPayload = z.input<typeof landingSectionPayloadSchema>

/** The content a type schema sees on save: the read's shape (empty text → null, missing lists → []). */
export function sectionContentForSave(content: z.output<typeof landingSectionPayloadSchema>['content']) {
  return {
    eyebrow: emptyToNull(content.eyebrow),
    heading: emptyToNull(content.heading),
    subtitle: emptyToNull(content.subtitle),
    body: emptyToNull(content.body),
    photos: content.photos ?? [],
    items: content.items ?? [],
    form_texts: content.form_texts ?? {},
  }
}

/**
 * Every photo inside a validated section content (its `photos` and anything inside `items`), with
 * where it sits. A photo is an object with string `path`, `alt` and `focus` — the shape of
 * landingPhotoInputSchema, the only photo a type schema may use.
 */
export function photosIn(value: unknown, path: string[] = []): { path: string; at: string }[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => photosIn(v, [...path, String(i)]))
  if (value != null && typeof value === 'object') {
    const o = value as Record<string, unknown>
    if (typeof o.path === 'string' && typeof o.alt === 'string' && typeof o.focus === 'string') {
      return [{ path: o.path, at: path.join('.') }]
    }
    return Object.entries(o).flatMap(([k, v]) => photosIn(v, [...path, k]))
  }
  return []
}

/**
 * Where a hub's season calendar uploads its photos (tj 2026-12-13): `<hub>/_calendar/` — a page slug
 * cannot start with `_`, so no page's folder is this one. The calendar may also keep any photo already
 * under `<hub>/` (the calendar's first photos came from /iceland/trips' own folder).
 */
export function hubCalendarPhotoFolder(hubSlug: string): string {
  return `${hubSlug}/_calendar/`
}

/**
 * Every guide / offer pointer inside a validated section content (FA-7.04 D8), with where it sits —
 * `guide_id` and `offer_id` keys holding a string, wherever they are. The save checks each one.
 */
export function referencesIn(value: unknown, path: string[] = []): { kind: 'guide' | 'offer' | 'post'; id: string; at: string }[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => referencesIn(v, [...path, String(i)]))
  if (value != null && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => {
      const at = [...path, k]
      if (k === 'guide_id' && typeof v === 'string') return [{ kind: 'guide' as const, id: v.toLowerCase(), at: at.join('.') }]
      if (k === 'offer_id' && typeof v === 'string') return [{ kind: 'offer' as const, id: v.toLowerCase(), at: at.join('.') }]
      if (k === 'post_id' && typeof v === 'string') return [{ kind: 'post' as const, id: v.toLowerCase(), at: at.join('.') }]
      return referencesIn(v, at)
    })
  }
  return []
}

/**
 * JSON text with object keys in a fixed order: jsonb hands keys back in its own order, so a photo
 * read back and the same photo as the form sends it must not count as a change (the hubs' rule).
 */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value != null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** The changed keys before and after (each in full), or null when nothing changed — then no audit row. */
export function auditDiff<K extends string>(
  before: Record<K, Json>,
  after: Record<K, Json>,
): { old_data: Json; new_data: Json } | null {
  const oldData: Record<string, Json> = {}
  const newData: Record<string, Json> = {}
  for (const key of Object.keys(after) as K[]) {
    if (canonical(before[key]) === canonical(after[key])) continue
    oldData[key] = before[key]
    newData[key] = after[key]
  }
  return Object.keys(newData).length === 0 ? null : { old_data: oldData, new_data: newData }
}

/**
 * The page's photo library (O-41: per page): every photo already on it — hero gallery, section
 * photos, photos inside items — each once, with the first alt text it was given.
 */
export function pagePhotoLibrary(page: {
  heroGallery: { path: string; alt: string }[]
  sections: { photos: { path: string; alt: string }[]; items: unknown }[]
}): { path: string; alt: string }[] {
  const seen = new Map<string, string>()
  const add = (path: string, alt: string) => { if (!seen.has(path)) seen.set(path, alt) }
  for (const p of page.heroGallery) add(p.path, p.alt)
  for (const s of page.sections) {
    for (const p of s.photos) add(p.path, p.alt)
    for (const p of photosIn(s.items)) add(p.path, '')
  }
  return [...seen].map(([path, alt]) => ({ path, alt }))
}
