/**
 * The CMS page of an offer (FA-7.13) — pure parts: what the page draws from the offer at render, and
 * whether the page may go live. No client, no env: the reads are in packages/db/src/landing-experience.ts.
 *
 * The offer (`experience_pages`) stays the source of price, guides and inquiries; the CMS page holds
 * only content and layout (docs/tasks/FA-7.13.md). So the data layer hands the route a copy of the
 * page whose sections carry the offer's numbers, filled in here, in memory, on every render — nothing
 * here is ever written back to `landing_sections`:
 *   - `offer_summary`: the box's "From" price = the hub card's (`offerFromPrice`); it overwrites a
 *     stored one. An offer with no price leaves the box the price typed in the panel (FA-7.25: the
 *     price of /experiences/half-and-full-day-trips is known only on the page), else "Price on request";
 *   - `guide_portraits`: the guides chosen in the section; where nobody is chosen, the offer's shown guides
 *     (`experience_guides`), in their order (FA-A.33) — the latter on the offer's own page only: a page at
 *     /<hub>/<slug> never takes them (FA-A.31);
 *   - `offer_prices`: the offer's current rows as totals (guide price + FA fee), fixed offers only.
 */
import { money, offerFromPrice, type OfferFrom, type PriceRow } from '../pricing/experience-price'
import { inquiryFormSchema, referencedIds } from './section-types'
import type { LandingGuideRef, LandingOfferRef, LandingPage, LandingSection } from './page'
import type { OfferPriceRow } from './types/experience'

/** What the page needs from the offer — read by the data layer. */
export type CmsOffer = {
  id: string
  slug: string
  name: string
  country: string
  rendersAsV2: boolean
  offerMode: 'fixed' | 'custom'
  /** The page's effective current rows (override folded in), as `getExperienceV2` returns them. */
  prices: PriceRow[]
  feePct: number
  currency: string
  priceFromCents: number | null
  priceToCents: number | null
  v1PriceFrom: number
  v1PriceType: string
  minDays: number
  maxDays: number | null
  maxAnglersPerGuide: number
  responseSlaHours: number
  /** The shown guides in page order: active `experience_guides` rows with `show_on_page`, active, not hidden guides. */
  guides: (LandingGuideRef & { isPrimary: boolean })[]
}

function cmsOfferFrom(offer: CmsOffer): OfferFrom | null {
  return offerFromPrice(offer)
}

/** The price table's cells: fixed offers (v2) only — the same rows the "from" price comes from. */
function cmsOfferPriceRows(offer: CmsOffer): OfferPriceRow[] {
  if (!offer.rendersAsV2 || offer.offerMode !== 'fixed') return []
  return offer.prices.map(r => ({
    days: r.days,
    anglers: r.anglers,
    total_cents: money(r.guidePriceCents, offer.feePct, r.currency).totalCents,
    currency: r.currency,
  }))
}

function asRecord(value: unknown): Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function withOfferData(section: LandingSection, offer: CmsOffer, from: OfferFrom | null, rows: OfferPriceRow[]): LandingSection {
  switch (section.type) {
    case 'offer_summary': {
      const items = Array.isArray(section.items) ? section.items : []
      const first = asRecord(items[0])
      const summary = {
        facts: [], price_unit: null, cta_note: null, footnote: null,
        ...first,
        ...(from != null ? { price_from_cents: from.cents, currency: from.currency } : { currency: first.currency ?? offer.currency }),
      }
      return { ...section, items: [summary] }
    }
    case 'guide_portraits':
      return referencedIds(section.items).guideIds.length > 0 ? section : { ...section, items: offer.guides.map(g => ({ guide_id: g.id })) }
    case 'offer_prices':
      return { ...section, items: rows }
    default:
      return section
  }
}

/** The page as the route draws it: its sections with the offer's numbers, and the offer among its refs. */
export function pageWithOffer(page: LandingPage, offer: CmsOffer): LandingPage {
  const from = cmsOfferFrom(offer)
  const rows = cmsOfferPriceRows(offer)
  const guides: Record<string, LandingGuideRef> = { ...page.refs.guides }
  for (const g of offer.guides) guides[g.id] = { id: g.id, firstName: g.firstName, base: g.base, photo: g.photo }
  const offerRef: LandingOfferRef = {
    id: offer.id,
    guideFirstName: offer.guides.find(g => g.isPrimary)?.firstName ?? offer.guides[0]?.firstName ?? null,
    country: offer.country,
    offerMode: offer.offerMode,
    currency: offer.currency,
    priceFromCents: offer.priceFromCents,
    priceToCents: offer.priceToCents,
    minDays: offer.minDays,
    maxDays: offer.maxDays,
    maxAnglersPerGuide: offer.maxAnglersPerGuide,
    responseSlaHours: offer.responseSlaHours,
  }
  return {
    ...page,
    experienceSlug: offer.slug,
    sections: page.sections.map(s => (page.kind !== 'experience' && s.type === 'guide_portraits' ? s : withOfferData(s, offer, from, rows))),
    refs: { ...page.refs, guides, offers: { ...page.refs.offers, [offer.id]: offerRef } },
  }
}

// ─── Going live ──────────────────────────────────────────────────────────────

type FormCheckSection = Pick<LandingSection, 'type' | 'visible' | 'items' | 'eyebrow' | 'heading' | 'subtitle' | 'body' | 'photos' | 'formTexts'>

/** A visible inquiry_form section whose content passes its schema: what an offer page needs to take inquiries. */
export function hasUsableInquiryForm(sections: FormCheckSection[]): boolean {
  return sections.some(s => s.type === 'inquiry_form' && s.visible && inquiryFormSchema.safeParse({
    eyebrow: s.eyebrow, heading: s.heading, subtitle: s.subtitle, body: s.body, photos: s.photos, items: s.items, form_texts: s.formTexts ?? {},
  }).success)
}

/** What the switch to "new" checks (FA-7.13). An empty list = the page may go live. */
export function cmsGoLiveProblems(state: {
  offerStatus: string | null
  h1: string | null
  sections: FormCheckSection[]
}): string[] {
  const problems: string[] = []
  if (state.offerStatus !== 'active') {
    problems.push(`The offer is not active (it is “${state.offerStatus ?? 'missing'}”), so its page cannot take inquiries.`)
  }
  if (state.h1 == null || state.h1.trim() === '') problems.push('The page has no H1.')
  if (!hasUsableInquiryForm(state.sections)) problems.push('The page has no visible inquiry form section, so visitors could not send an inquiry.')
  return problems
}
