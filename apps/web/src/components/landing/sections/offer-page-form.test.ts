/**
 * FA-7.13 (tj 2026-12-16, decision A point 4) — the form on an offer's CMS page always files against
 * that offer with its rules: an option with no offer, or with another offer, sets only
 * `selected_option`; no landing day rule (`form_type`) and no `pageSlug` (the funnel sends the slug).
 * Red proof: the landing page's own builder (`pageInquiryForm`) on the same sections gives a form
 * with no offer, another offer and the 1-day rule.
 */
import { describe, expect, it } from 'vitest'
import { offerPageInquiryForm, type OfferPageWizard } from './offer-page-form'
import { pageInquiryForm } from '../section-registry'
import { EMPTY_LANDING_REFS, type LandingRefs, type LandingSection } from '@fa/db/shared/landing/page'

const OFFER = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101'
const OTHER = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202'

const wizard: OfferPageWizard = {
  experiencePageId: OFFER, experienceName: 'Backcountry day', country: 'New Zealand', responseSlaHours: 24,
  licenseUrl: null, minDays: 2, maxDays: 5, maxAnglersPerGuide: 3, whatsappUrl: null,
}

const refs: LandingRefs = {
  ...EMPTY_LANDING_REFS,
  offers: {
    [OTHER]: { id: OTHER, guideFirstName: 'Jon', country: 'Iceland', offerMode: 'custom', currency: 'EUR', priceFromCents: null, priceToCents: null, minDays: 3, maxDays: 7, maxAnglersPerGuide: 2, responseSlaHours: 48 },
  },
  species: ['Brown trout'],
}

const form = (items: unknown, over: Partial<LandingSection> = {}): LandingSection => ({
  id: 's1', type: 'inquiry_form', position: 1, visible: true, background: 'cream', eyebrow: null, heading: 'Send your inquiry',
  subtitle: null, body: null, photos: [], items, formTexts: {}, ...over,
})

describe('offerPageInquiryForm', () => {
  it('no options: the base runs on the offer’s rules, no form_type, no pageSlug', () => {
    const out = offerPageInquiryForm([form([])], refs, wizard)
    expect(out?.choices).toEqual([])
    expect(out?.base).toMatchObject({ experiencePageId: OFFER, minDays: 2, maxDays: 5, maxAnglersPerGuide: 3, country: 'New Zealand', species: ['Brown trout'] })
    expect(out?.base.formType).toBeUndefined()
    expect(out?.base.pageSlug).toBeUndefined()
  })

  it('options with no offer and with ANOTHER offer: every choice files against this offer, the label is only selected_option', () => {
    const out = offerPageInquiryForm([form([{ label: 'Classic', offer_id: null }, { label: 'Big fish', offer_id: OTHER }])], refs, wizard)
    expect(out?.choices.map(c => [c.offerId, c.wizard.experiencePageId, c.wizard.selectedOption, c.wizard.minDays, c.wizard.maxDays, c.wizard.maxAnglersPerGuide, c.wizard.country, c.wizard.formType]))
      .toEqual([
        [OFFER, OFFER, 'Classic', 2, 5, 3, 'New Zealand', undefined],
        [OFFER, OFFER, 'Big fish', 2, 5, 3, 'New Zealand', undefined],
      ])
  })

  it('RED (what the landing builder does with the same section): no offer / the other offer, the 1-day rule, form_type', () => {
    const out = pageInquiryForm([form([{ label: 'Classic', offer_id: null }, { label: 'Big fish', offer_id: OTHER }])], refs, 'experiences/seed-backcountry-day-nz', 'Backcountry day')
    expect(out?.choices.map(c => [c.wizard.experiencePageId, c.wizard.minDays, c.wizard.formType])).toEqual([
      [null, 1, 'inquiry_form'],
      [OTHER, 1, 'inquiry_form'],
    ])
  })

  it('a hidden form, or none: no form', () => {
    expect(offerPageInquiryForm([form([], { visible: false })], refs, wizard)).toBeNull()
    expect(offerPageInquiryForm([], refs, wizard)).toBeNull()
  })
})
