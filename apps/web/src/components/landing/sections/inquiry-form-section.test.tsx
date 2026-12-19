/**
 * tj 2026-12-13 — the inquiry form on a page built from sections promises one reply time for the
 * whole page. Picking an option whose offer says 48 h must not change it (it did: the local seed's
 * Salmon Week turned "24 h" into "48 h" in the card header and on the success screen).
 */
import { describe, it, expect } from 'vitest'
import { inquiryChoices } from './inquiry-form-section'
import { LANDING_RESPONSE_SLA_HOURS } from '@fa/db/shared/landing/form-rules'
import { EMPTY_LANDING_REFS, type LandingOfferRef } from '@fa/db/shared/landing/page'
import type { InquiryFormData } from '@fa/db/shared/landing/section-types'

const offer = (id: string, responseSlaHours: number): LandingOfferRef => ({
  id, guideFirstName: 'Jon', country: 'Iceland', offerMode: 'fixed', currency: 'EUR',
  priceFromCents: null, priceToCents: null, minDays: 1, maxDays: null, maxAnglersPerGuide: 2, responseSlaHours,
})

const DATA = {
  eyebrow: null, heading: 'Send your inquiry', subtitle: null, photos: [], form_texts: {},
  items: [
    { label: 'Classic', offer_id: 'aaaaaaaa-0000-4000-8000-000000000001' },
    { label: 'Big fish', offer_id: 'aaaaaaaa-0000-4000-8000-000000000002' },
    { label: 'Ask us', offer_id: null },
  ],
} as unknown as InquiryFormData

const REFS = {
  ...EMPTY_LANDING_REFS,
  offers: {
    'aaaaaaaa-0000-4000-8000-000000000001': offer('aaaaaaaa-0000-4000-8000-000000000001', 48),
    'aaaaaaaa-0000-4000-8000-000000000002': offer('aaaaaaaa-0000-4000-8000-000000000002', 12),
  },
}

describe('inquiry_form — one reply time for the page', () => {
  it('every option, with an offer or without, promises the page\'s 24 h — never its offer\'s own', () => {
    expect(LANDING_RESPONSE_SLA_HOURS).toBe(24)
    const hours = inquiryChoices(DATA, REFS, 'iceland/day-trips').map(c => c.wizard.responseSlaHours)
    expect(hours).toEqual([24, 24, 24])
  })
})
