/**
 * FA-7.13 — the CMS page of an offer, pure parts.
 *
 *   ‣ `offerFromPrice`: the hub card's three cases (v2 fixed: lowest total; v2 custom: lower bound, no
 *     fee; v1: legacy price_from, none on request).
 *   ‣ `pageWithOffer`: the summary's price and the price rows come from the offer — a price stored in the
 *     section is overwritten, an offer without a price shows none; the guides are the section's, else the
 *     offer's (FA-A.33); other sections untouched.
 *   ‣ `cmsGoLiveProblems`: red cases — offer not active, no H1, no visible/valid inquiry form.
 */
import { describe, expect, it } from 'vitest'
import { offerFromPrice } from '../pricing/experience-price'
import { cmsGoLiveProblems, pageWithOffer, type CmsOffer } from './experience-cms'
import { EMPTY_LANDING_REFS, type LandingPage, type LandingSection } from './page'
import { offerPricesRenderSchema } from './types/experience'
import { offerSummarySchema } from './section-types'

const fixed: CmsOffer = {
  id: 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101',
  slug: 'seed-backcountry-day-nz',
  name: 'Backcountry day',
  country: 'New Zealand',
  rendersAsV2: true,
  offerMode: 'fixed',
  prices: [
    { days: 1, anglers: 2, guidePriceCents: 65_000, currency: 'NZD' },
    { days: 2, anglers: 2, guidePriceCents: 120_000, currency: 'NZD' },
  ],
  feePct: 0.2,
  currency: 'NZD',
  priceFromCents: 65_000,
  priceToCents: null,
  v1PriceFrom: 650,
  v1PriceType: 'per_person',
  minDays: 1,
  maxDays: 3,
  maxAnglersPerGuide: 2,
  responseSlaHours: 24,
  guides: [
    { id: '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c05', firstName: 'Backup', base: null, photo: null, isPrimary: false },
    { id: '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c04', firstName: 'Hana', base: 'Queenstown', photo: null, isPrimary: true },
  ],
}

const section = (type: string, items: unknown, over: Partial<LandingSection> = {}): LandingSection => ({
  id: `s-${type}`, type, position: 1, visible: true, background: 'cream', eyebrow: null, heading: null, subtitle: null,
  body: null, photos: [], items, formTexts: {}, ...over,
})

const page = (sections: LandingSection[]): LandingPage => ({
  id: 'p1', kind: 'experience', hubSlug: 'new-zealand', slug: null, experienceId: fixed.id, experienceSlug: null,
  metaTitle: 't', metaDescription: 'd', h1: 'Backcountry day', heroDescription: null, heroGallery: [], cta: null,
  visible: false, updatedAt: '2026-12-16T00:00:00Z', sections, refs: EMPTY_LANDING_REFS,
})

describe('offerFromPrice — the hub card’s number', () => {
  it('v2 fixed: the lowest total of the rows, the FA fee included', () => {
    expect(offerFromPrice(fixed)).toEqual({ cents: 78_000, currency: 'NZD' })
  })
  it('v2 custom: the stored lower bound, no fee added', () => {
    expect(offerFromPrice({ ...fixed, offerMode: 'custom', prices: [], priceFromCents: 45_050, priceToCents: 320_000, currency: 'EUR' }))
      .toEqual({ cents: 45_050, currency: 'EUR' })
  })
  it('v1: the legacy price_from in major units; none on request', () => {
    expect(offerFromPrice({ ...fixed, rendersAsV2: false, v1PriceFrom: 450.5, currency: 'EUR' })).toEqual({ cents: 45_050, currency: 'EUR' })
    expect(offerFromPrice({ ...fixed, rendersAsV2: false, v1PriceType: 'request' })).toBeNull()
  })
  it('v2 fixed with no rows: none ("Price on request")', () => {
    expect(offerFromPrice({ ...fixed, prices: [] })).toBeNull()
  })
})

describe('pageWithOffer — the offer’s numbers, never the section’s', () => {
  const stored = [{ facts: ['Region'], price_from_cents: 1, currency: 'USD', price_unit: '/ 2', cta_note: null, footnote: null }]

  it('offer_summary: a stored price is replaced by the offer’s; the texts stay', () => {
    const out = pageWithOffer(page([section('offer_summary', stored)]), fixed)
    const parsed = offerSummarySchema.parse({ photos: [], items: out.sections[0]!.items })
    expect(parsed.items[0]).toMatchObject({ facts: ['Region'], price_from_cents: 78_000, currency: 'NZD' })
  })

  it('offer_summary: an offer with no price keeps the one typed in the box, and shows none where none is (FA-7.25)', () => {
    const priceOf = (items: unknown[]) => {
      const out = pageWithOffer(page([section('offer_summary', items)]), { ...fixed, prices: [] })
      return offerSummarySchema.parse({ photos: [], items: out.sections[0]!.items }).items[0]!
    }
    expect(priceOf(stored)).toMatchObject({ price_from_cents: 1, currency: 'USD' })
    expect(priceOf([])).toMatchObject({ price_from_cents: null, currency: 'NZD' })
  })

  it('offer_summary with no item gets one, with the price', () => {
    const out = pageWithOffer(page([section('offer_summary', [])]), fixed)
    expect(offerSummarySchema.parse({ photos: [], items: out.sections[0]!.items }).items[0]!.price_from_cents).toBe(78_000)
  })

  it('guide_portraits with nobody chosen: the offer’s shown guides, in order, resolved in refs (first name, base)', () => {
    const out = pageWithOffer(page([section('guide_portraits', [])]), fixed)
    expect(out.sections[0]!.items).toEqual(fixed.guides.map(g => ({ guide_id: g.id })))
    expect(out.refs.guides[fixed.guides[1]!.id]).toEqual({ id: fixed.guides[1]!.id, firstName: 'Hana', base: 'Queenstown', photo: null })
    expect(out.refs.offers[fixed.id]).toMatchObject({ guideFirstName: 'Hana', minDays: 1, maxDays: 3, maxAnglersPerGuide: 2 })
  })

  it('guide_portraits: the guides chosen in the section win over the offer’s, each section on its own (FA-A.33)', () => {
    const chosen = [{ guide_id: '00000000-0000-4000-8000-000000000002' }, { guide_id: '00000000-0000-4000-8000-000000000001' }]
    const out = pageWithOffer(page([section('guide_portraits', chosen), section('guide_portraits', [])]), fixed)
    expect(out.sections[0]!.items).toEqual(chosen)
    expect(out.sections[1]!.items).toEqual(fixed.guides.map(g => ({ guide_id: g.id })))
    expect(pageWithOffer(page([section('guide_portraits', chosen)]), { ...fixed, guides: [] }).sections[0]!.items).toEqual(chosen)
  })

  it('offer_prices: the current rows as totals (fixed only), valid for the renderer', () => {
    const out = pageWithOffer(page([section('offer_prices', [], { heading: 'Price' })]), fixed)
    const parsed = offerPricesRenderSchema.parse({ eyebrow: null, heading: 'Price', body: null, photos: [], items: out.sections[0]!.items })
    expect(parsed.items).toEqual([
      { days: 1, anglers: 2, total_cents: 78_000, currency: 'NZD' },
      { days: 2, anglers: 2, total_cents: 144_000, currency: 'NZD' },
    ])
    const custom = pageWithOffer(page([section('offer_prices', [])]), { ...fixed, offerMode: 'custom' })
    expect(custom.sections[0]!.items).toEqual([])
  })

  it('other sections and the page fields are untouched; the input page is not mutated', () => {
    const p = page([section('faq', [{ question: 'Q', answer: 'A' }]), section('offer_summary', stored)])
    const out = pageWithOffer(p, fixed)
    expect(out.sections[0]).toBe(p.sections[0])
    expect(p.sections[1]!.items).toBe(stored)
    expect(out.experienceSlug).toBe(fixed.slug)
    expect(out.h1).toBe(p.h1)
  })
})

describe('cmsGoLiveProblems', () => {
  const form = section('inquiry_form', [])
  it('a complete page on an active offer → no problem', () => {
    expect(cmsGoLiveProblems({ offerStatus: 'active', h1: 'Trip', sections: [form] })).toEqual([])
  })
  it.each([
    ['the offer is not active', { offerStatus: 'draft', h1: 'Trip', sections: [form] }, /not active/],
    ['no H1', { offerStatus: 'active', h1: '  ', sections: [form] }, /no H1/],
    ['no form section', { offerStatus: 'active', h1: 'Trip', sections: [section('faq', [])] }, /no visible inquiry form/],
    ['a hidden form section', { offerStatus: 'active', h1: 'Trip', sections: [{ ...form, visible: false }] }, /no visible inquiry form/],
    ['a form section that fails its schema', { offerStatus: 'active', h1: 'Trip', sections: [section('inquiry_form', [{ label: '' }])] }, /no visible inquiry form/],
  ])('RED: %s → refused with the reason', (_, state, reason) => {
    const problems = cmsGoLiveProblems(state)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatch(reason)
  })
})
