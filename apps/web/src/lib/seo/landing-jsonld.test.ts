/**
 * The JSON-LD of a page built from sections (tj 2026-12-14): BreadcrumbList always, FAQPage only
 * from visible FAQ sections that pass the FAQ schema — none at all without one.
 */
import { describe, it, expect } from 'vitest'
import type { LandingSection } from '@fa/db/shared/landing/page'
import { buildLandingJsonLd, landingFaqEntries } from './landing-jsonld'

const section = (type: string, visible: boolean, items: unknown): LandingSection => ({
  id: `${type}-${String(visible)}`, type, position: 1, visible, background: 'cream',
  eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items,
})
const page = (sections: LandingSection[]) => ({ hubSlug: 'iceland', slug: 'trips', h1: 'Fly fishing in Iceland', sections })

describe('buildLandingJsonLd', () => {
  // tj 2026-12-14 (round 2): a crumb never points at a redirecting URL. /iceland 301s to its page
  // built from sections (PAGE_MOVES), so the hub crumb links that page; on that page itself the hub
  // crumb would be the page again — two levels.
  it('RED (pointed at the redirecting /iceland): Home → Iceland (its landing page, /iceland/trips) → the page', () => {
    expect(buildLandingJsonLd({ ...page([]), slug: 'day-trips', h1: 'Day trips' }, 'https://x.test').breadcrumb).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://x.test' },
        { '@type': 'ListItem', position: 2, name: 'Iceland', item: 'https://x.test/iceland/trips' },
        { '@type': 'ListItem', position: 3, name: 'Day trips', item: 'https://x.test/iceland/day-trips' },
      ],
    })
  })

  it('RED (Home → Iceland → itself): on the hub\'s own landing page, two levels — Home → the page', () => {
    expect(buildLandingJsonLd(page([]), 'https://x.test').breadcrumb).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://x.test' },
        { '@type': 'ListItem', position: 2, name: 'Fly fishing in Iceland', item: 'https://x.test/iceland/trips' },
      ],
    })
  })

  it('a hub with no move keeps its own address as the hub crumb', () => {
    const crumbs = buildLandingJsonLd({ ...page([]), hubSlug: 'norway', slug: 'day-trips', h1: 'Day trips' }, 'https://x.test').breadcrumb
    expect((crumbs.itemListElement as unknown[])[1]).toEqual({ '@type': 'ListItem', position: 2, name: 'Norway', item: 'https://x.test/norway' })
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
