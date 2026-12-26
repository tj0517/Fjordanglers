/**
 * A new page at /<hub>/<slug> (FA-A.31): its address, its starting sections, and what a copy of another
 * page's sections becomes. Client-safe, no I/O; the write is packages/db/src/cms/hub-page-write.ts.
 */
import type { Json } from '../../database.types'
import { referencedIds } from './section-types'
import { SHARED_SECTION_IDS } from './shared-section-types'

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

/** A section as it is stored; a shared one holds no content of its own, or only its guides / questions (FA-7.25). */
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

const summary = (currency: string): Partial<SectionContent> => ({
  items: [{
    facts: [],
    price_from_cents: null,
    currency: SECTION_CURRENCIES.has(currency) ? currency : 'USD',
    price_unit: null,
    cta_note: null,
    footnote: null,
  }],
})

const shared = (type: string, position: number, id: string) => section(type, position, { shared_section_id: id })

/**
 * An offer's page starts as the pattern's trip page (FA-7.25): the price box, who takes you out, the
 * offer's price table, booking, good to know, the form. The shared texts are references, so they are the
 * same as everywhere; the guides and the page's own questions are added on the page.
 */
export function offerStartingSections(offer: { currency: string }): SectionContent[] {
  return [
    section('offer_summary', 0, summary(offer.currency)),
    shared('guide_portraits', 1, SHARED_SECTION_IDS.guides),
    section('offer_prices', 2, PRICE_HEADING),
    shared('step_cards', 3, SHARED_SECTION_IDS.booking),
    shared('faq', 4, SHARED_SECTION_IDS.faq),
    section('inquiry_form', 5),
  ]
}

/** A blank page: the same without an offer. Its price is typed into the box; until then it says “Price on request”. */
export function blankStartingSections(): SectionContent[] {
  return [
    section('offer_summary', 0, summary('USD')),
    shared('guide_portraits', 1, SHARED_SECTION_IDS.guides),
    shared('step_cards', 2, SHARED_SECTION_IDS.booking),
    shared('faq', 3, SHARED_SECTION_IDS.faq),
    section('inquiry_form', 4),
  ]
}

/** Offer pointers emptied, wherever they are: another page's offers must not collect this page's inquiries. */
function withoutOffers(value: Json): Json {
  if (Array.isArray(value)) return value.map(withoutOffers)
  if (value == null || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, key === 'offer_id' ? null : withoutOffers(v ?? null)]))
}

/** An offer's page shows the offer's price, never one stored in its summary, so a copy does not bring that out. */
function withoutStoredPrice(items: Json): Json {
  return Array.isArray(items)
    ? items.map(i => (i != null && typeof i === 'object' && !Array.isArray(i) ? { ...i, price_from_cents: null } : i))
    : items
}

/**
 * The sections of a copy, in the source's order (FA-A.33: a page under a country has no offer). A shared
 * section stays shared; the offer's price table becomes an empty list to fill in by hand (tj, 2026-12-19).
 * `offerGuides`: when an offer's page is copied, the offer's guides. They fill a "Your guides" nobody was
 * chosen in, as that page draws them — a shared one too (FA-7.25: it keeps the shared words and gets its
 * own guides); `peopled` names the shared sections that have people of their own.
 */
export function copiedSections(source: readonly SectionContent[], offerGuides: readonly string[] | null, peopled: ReadonlySet<string> = new Set()): SectionContent[] {
  return [...source]
    .sort((a, b) => a.position - b.position)
    .map((s, position): SectionContent => {
      if (s.type === 'offer_prices') {
        return section('price_list', position, { visible: s.visible, background: s.background, eyebrow: s.eyebrow, heading: s.heading })
      }
      const nobody = referencedIds(s.items).guideIds.length === 0 && (s.shared_section_id == null || !peopled.has(s.shared_section_id))
      if (s.type === 'guide_portraits' && offerGuides != null && nobody) {
        return { ...s, position, items: offerGuides.map(guide_id => ({ guide_id })) }
      }
      if (s.shared_section_id != null) return { ...s, position }
      const items = withoutOffers(s.items)
      return { ...s, position, items: s.type === 'offer_summary' && offerGuides != null ? withoutStoredPrice(items) : items }
    })
}
