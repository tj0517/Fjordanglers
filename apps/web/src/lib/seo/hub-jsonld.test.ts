import { describe, it, expect } from 'vitest'
import { buildHubJsonLd, hubCrumbName } from './hub-jsonld'
import { serializeJsonLd } from './offer-jsonld'
import type { DestinationHubSkeleton } from '@fa/db/shared/destinations'
import type { FaqPageEntry } from './faq-jsonld'

const SITE = 'https://example.test'

const HUB: DestinationHubSkeleton = { slug: 'norway', group: 'Nordic', countries: ['Norway'] }
/** FA-7.14: the list's name is the hub page's H1, the FAQ its visible FAQ section's entries. */
const input = (faq: FaqPageEntry[], list = offers) => ({ hub: HUB, name: 'Guided Fishing Trips in Norway', faq, offers: list })

const offers: { page: { path: string; experience_name: string; hero_image_url: string | null } }[] = [
  { page: { path: '/experiences/a', experience_name: 'Offer A', hero_image_url: 'https://img.test/a.jpg' } },
  { page: { path: '/patagonia/b', experience_name: 'Offer B', hero_image_url: null } },
]

describe('buildHubJsonLd (FA-1.82)', () => {
  it('always emits ItemList and BreadcrumbList (Home → hub)', () => {
    const ld = buildHubJsonLd(input([]), SITE)
    expect(ld.itemList['@type']).toBe('ItemList')
    expect(ld.itemList.numberOfItems).toBe(2)
    // Each offer at its current address (FA-A.31): its own, or its page under a hub.
    expect(JSON.parse(JSON.stringify(ld.itemList.itemListElement)).map((e: { item: { url: string } }) => e.item.url)).toEqual([`${SITE}/experiences/a`, `${SITE}/patagonia/b`])
    expect(ld.itemList.name).toBe('Guided Fishing Trips in Norway')
    expect(ld.breadcrumb['@type']).toBe('BreadcrumbList')
    expect(ld.breadcrumb.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE },
      { '@type': 'ListItem', position: 2, name: 'Norway', item: `${SITE}/norway` },
    ])
  })

  it('FAQPage only when the hub has FAQ', () => {
    expect(buildHubJsonLd(input([]), SITE).faq).toBeNull()
    expect(buildHubJsonLd(input([]), SITE).faq).toBeNull()
    const ld = buildHubJsonLd(input([{ question: 'Q1?', answer: 'A1.' }]), SITE)
    expect(ld.faq).toEqual({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [{ '@type': 'Question', name: 'Q1?', acceptedAnswer: { '@type': 'Answer', text: 'A1.' } }],
    })
  })

  it('a hub with no offers still emits an (empty) ItemList and the breadcrumb', () => {
    const ld = buildHubJsonLd(input([], []), SITE)
    expect(ld.itemList.numberOfItems).toBe(0)
    expect(ld.breadcrumb).toBeDefined()
  })

  it('FAQ text cannot close the script tag', () => {
    const ld = buildHubJsonLd(input([{ question: 'Q?', answer: '</script><b>x</b> & y' }]), SITE)
    const text = serializeJsonLd(ld.faq!)
    expect(text).not.toContain('</script>')
    expect(JSON.parse(text).mainEntity[0].acceptedAnswer.text).toBe('</script><b>x</b> & y')
  })
})

describe('hubCrumbName', () => {
  it('is the country for a single-country hub and the region otherwise', () => {
    expect(hubCrumbName({ group: 'Nordic', countries: ['Iceland'] })).toBe('Iceland')
    expect(hubCrumbName({ group: 'Patagonia' })).toBe('Patagonia')
    expect(hubCrumbName({ group: 'New Zealand' })).toBe('New Zealand')
  })
})
