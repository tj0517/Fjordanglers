/**
 * The JSON-LD of a page built from sections (tj 2026-12-14): BreadcrumbList always, FAQPage only
 * from visible FAQ sections that pass the FAQ schema — none at all without one.
 */
import { describe, it, expect } from 'vitest'
import type { LandingSection } from '@/lib/landing/page'
import { buildLandingJsonLd, landingFaqEntries } from './landing-jsonld'

const section = (type: string, visible: boolean, items: unknown): LandingSection => ({
  id: `${type}-${String(visible)}`, type, position: 1, visible, background: 'cream',
  eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items,
})
const page = (sections: LandingSection[]) => ({ hubSlug: 'iceland', slug: 'trips', h1: 'Fly fishing in Iceland', sections })

describe('buildLandingJsonLd', () => {
  it('a breadcrumb Home → hub → page on every page', () => {
    expect(buildLandingJsonLd(page([]), 'https://x.test').breadcrumb).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://x.test' },
        { '@type': 'ListItem', position: 2, name: 'Iceland', item: 'https://x.test/iceland' },
        { '@type': 'ListItem', position: 3, name: 'Fly fishing in Iceland', item: 'https://x.test/iceland/trips' },
      ],
    })
  })

  it('red: no visible FAQ → no FAQPage (an empty one is invalid markup)', () => {
    expect(buildLandingJsonLd(page([section('faq', false, [{ question: 'Q?', answer: 'A.' }])]), 'https://x.test').faq).toBeNull()
    expect(buildLandingJsonLd(page([section('rich_text', true, [])]), 'https://x.test').faq).toBeNull()
  })

  it('every visible FAQ section, in order; a malformed one is left out as the page leaves it out', () => {
    expect(landingFaqEntries(page([
      section('faq', true, [{ question: 'One?', answer: 'Yes.' }]),
      section('faq', true, [{ question: '', answer: 'no question' }]),
      section('faq', true, [{ question: 'Two?', answer: 'No.' }]),
    ]))).toEqual([{ question: 'One?', answer: 'Yes.' }, { question: 'Two?', answer: 'No.' }])
  })
})
