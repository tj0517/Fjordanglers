/**
 * A new page at /<hub>/<slug> (FA-A.31): its address, its starting sections, and what a copy of another
 * page's sections becomes. Client-safe, no I/O; the write is packages/db/src/cms/hub-page-write.ts.
 */
import type { Json } from '../../database.types'
import { referencedIds } from './section-types'

export const PAGE_SLUG_MAX = 60
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
/** Addresses under a hub that are routes of their own (a test compares this with the site's folders). */
export const RESERVED_PAGE_SLUGS: readonly string[] = ['preview']

/** Why the address may not be used, or null. Whether it is taken is the database's to say. */
export function pageSlugProblem(slug: string): string | null {
  if (slug === '') return 'Type the address.'
  if (slug.length > PAGE_SLUG_MAX) return `The address is at most ${PAGE_SLUG_MAX} characters.`
  if (!SLUG.test(slug)) return 'Use lowercase letters, digits and single hyphens, e.g. “trout-week”.'
  if (RESERVED_PAGE_SLUGS.includes(slug)) return `“${slug}” is used by the site itself. Pick another address.`
  return null
}

/** An address from an offer's slug: those may hold double hyphens and be longer. */
export function pageSlugFrom(text: string): string {
  const clean = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  if (clean.length <= PAGE_SLUG_MAX) return clean
  const cut = clean.slice(0, PAGE_SLUG_MAX + 1)
  return cut.slice(0, Math.max(cut.lastIndexOf('-'), 1))
}

/** "trout-week" → "Trout week" (tj, 2026-12-19): the title of a blank page. */
export function titleFromSlug(slug: string): string {
  const words = slug.replaceAll('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** `text` cut to `max` characters at a word, with an ellipsis — the columns' length checks. */
export function clip(text: string, max: number): string {
  const t = text.trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`
}

// ─── Sections ────────────────────────────────────────────────────────────────

/** A section as it is stored; a shared one holds no content of its own. */
export type SectionContent = {
  type: string
  position: number
  visible: boolean
  background: string
  shared_section_id: string | null
  eyebrow: string | null
  heading: string | null
  subtitle: string | null
  body: string | null
  photos: Json
  items: Json
  form_texts: Json
}

const section = (type: string, position: number, own: Partial<SectionContent> = {}): SectionContent => ({
  type, position, visible: true, background: 'cream', shared_section_id: null,
  eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [], form_texts: {}, ...own,
})

const SECTION_CURRENCIES = new Set(['USD', 'EUR', 'ISK', 'GBP', 'NOK', 'SEK', 'NZD'])
const PRICE_HEADING = { eyebrow: 'Money', heading: 'Price' }

const summary = (currency: string, answerHours: number): Partial<SectionContent> => ({
  items: [{
    facts: [],
    promises: ['Inquiry is free and non-binding', 'Deposit only after you accept the offer', `We answer within ${answerHours} h`],
    price_label: null,
    price_from_cents: null,
    currency: SECTION_CURRENCIES.has(currency) ? currency : 'USD',
    price_unit: null,
    cta_note: null,
    footnote: null,
  }],
})

/** The default set of an offer's page: the summary with the three v2 promises, guides, price table, form. */
export function offerStartingSections(offer: { currency: string; responseSlaHours: number }): SectionContent[] {
  return [
    section('offer_summary', 0, summary(offer.currency, offer.responseSlaHours)),
    section('guide_portraits', 1),
    section('offer_prices', 2, PRICE_HEADING),
    section('inquiry_form', 3),
  ]
}

/** A blank page: the same without an offer, so the price list is filled in by hand. */
export function blankStartingSections(): SectionContent[] {
  return [
    section('offer_summary', 0, summary('USD', 24)),
    section('guide_portraits', 1),
    section('price_list', 2, PRICE_HEADING),
    section('inquiry_form', 3),
  ]
}

export type CopyRules = {
  /** `same`: the copy keeps the source's offer. `other`: it gets another one. `none`: it has no offer. */
  link: 'same' | 'other' | 'none'
  /** Who "Your guides" starts with; null = the guides stored in the source's section. */
  guideIds: readonly string[] | null
  /**
   * `guideIds` only fill a section nobody was chosen in (FA-A.33), as an offer's page draws it. A shared
   * section passed here has its people in the shared row, so it stays as it is.
   */
  keepChosen?: boolean
}

/** Offer pointers emptied, wherever they are: another page's offers must not collect this page's inquiries. */
function withoutOffers(value: Json): Json {
  if (Array.isArray(value)) return value.map(withoutOffers)
  if (value == null || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, key === 'offer_id' ? null : withoutOffers(v ?? null)]))
}

/** A price stored in the summary: the offer's is read at render, never copied. */
function withoutStoredPrice(items: Json): Json {
  return Array.isArray(items)
    ? items.map(i => (i != null && typeof i === 'object' && !Array.isArray(i) ? { ...i, price_from_cents: null } : i))
    : items
}

/**
 * The sections of a copy, in the source's order. A shared section stays shared. tj, 2026-12-19:
 *   - a copy that gets another offer loses the hand-written price list; the offer's table takes its place;
 *   - a copy without an offer gets an empty hand-written list where the offer's table was.
 */
export function copiedSections(source: readonly SectionContent[], { link, guideIds, keepChosen = false }: CopyRules): SectionContent[] {
  const sorted = [...source].sort((a, b) => a.position - b.position)
  let hasTable = sorted.some(s => s.type === 'offer_prices')

  return sorted
    .flatMap((s): SectionContent[] => {
      if (link === 'other' && s.type === 'price_list') {
        if (hasTable) return []
        hasTable = true
        return [section('offer_prices', 0, { visible: s.visible, background: s.background, ...PRICE_HEADING })]
      }
      if (link === 'none' && s.type === 'offer_prices') {
        return [section('price_list', 0, { visible: s.visible, background: s.background, eyebrow: s.eyebrow, heading: s.heading })]
      }
      const chosen = keepChosen && (s.shared_section_id != null || referencedIds(s.items).guideIds.length > 0)
      if (s.type === 'guide_portraits' && guideIds != null && !chosen) {
        return [{ ...s, items: guideIds.map(guide_id => ({ guide_id })) }]
      }
      if (s.shared_section_id != null) return [s]
      const items = link === 'same' ? s.items : withoutOffers(s.items)
      return [{ ...s, items: s.type === 'offer_summary' && link !== 'none' ? withoutStoredPrice(items) : items }]
    })
    .map((s, position) => ({ ...s, position }))
}
