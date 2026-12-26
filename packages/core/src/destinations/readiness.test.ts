/** The readiness rule and "Asked for, not offered" (FA-A.41) on exact, invented inputs. */
import { describe, expect, it } from 'vitest'
import { askedElsewhere, computeReadiness, type ReadinessGuide, type ReadinessPage, type ReadinessRows } from './readiness'

const TODAY = '2026-12-26'
const guide = (id: string, over: Partial<ReadinessGuide> = {}): ReadinessGuide => ({ id, name: `Guide ${id}`, country: 'Norway', active: true, ...over })
const price = (guideId: string, over: Partial<ReadinessRows['prices'][number]> = {}) => ({ guideId, state: 'confirmed', validTo: null, ...over })
const page = (id: string, over: Partial<ReadinessPage> = {}): ReadinessPage => ({ id, title: `Page ${id}`, kind: 'page', hubSlug: 'norway', slug: id, visible: true, offerActive: null, ...over })
const HUB = page('hub', { kind: 'hub', slug: null })
const TRIP = page('trip')
const THREE = ['a', 'b', 'c']

/** Norway, ready, unless a part is replaced. */
const norway = (over: Partial<ReadinessRows> = {}) =>
  computeReadiness({ guides: THREE.map(id => guide(id)), prices: THREE.map(id => price(id)), pages: [HUB, TRIP], ...over }, TODAY).find(c => c.country === 'Norway')!
const links = (...ids: string[]) => ids.map(id => ({ id, name: `Guide ${id}` }))

describe('the boundaries', () => {
  it('3 guides, 3 price lists, both pages: ready, nothing missing', () => {
    expect(norway()).toEqual({ country: 'Norway', guides: 3, priceLists: 3, countryPage: true, tripPage: true, ready: true, blocking: [], other: [] })
  })

  it('2 guides: not ready, 1 guide missing, and the price list of the third', () => {
    const row = norway({ guides: [guide('a'), guide('b')] })
    expect(row).toMatchObject({ guides: 2, priceLists: 2, ready: false })
    expect(row.blocking).toEqual([{ kind: 'guides', missing: 1 }, { kind: 'price_lists', missing: 1, guides: [] }])
  })

  it('2 price lists: not ready, 1 missing, and it leads to the guide without one', () => {
    const row = norway({ prices: [price('a'), price('b')] })
    expect(row).toMatchObject({ guides: 3, priceLists: 2, ready: false })
    expect(row.blocking).toEqual([{ kind: 'price_lists', missing: 1, guides: links('c') }])
  })

  it('a fourth guide without a price list is shown and does not block', () => {
    const row = norway({ guides: [...THREE, 'd'].map(id => guide(id)) })
    expect(row).toMatchObject({ guides: 4, priceLists: 3, ready: true, blocking: [] })
    expect(row.other).toEqual([{ kind: 'price_lists', missing: 1, guides: links('d') }])
  })

  it('the country page off, or not there', () => {
    expect(norway({ pages: [{ ...HUB, visible: false }, TRIP] })).toMatchObject({ countryPage: false, ready: false, blocking: [{ kind: 'country_page', pages: [{ id: 'hub', name: 'Page hub' }] }] })
    expect(norway({ pages: [TRIP] })).toMatchObject({ countryPage: false, ready: false, blocking: [{ kind: 'country_page', pages: [] }] })
  })

  it('no trip page', () => {
    expect(norway({ pages: [HUB] })).toMatchObject({ tripPage: false, ready: false, blocking: [{ kind: 'trip_page', pages: [] }] })
  })
})

describe('RED: a price list that does not count', () => {
  const others = [price('a'), price('b')]
  it.each([
    ['only proposed',           price('c', { state: 'proposed' })],
    ['rejected',                price('c', { state: 'rejected' })],
    ['past its end date',       price('c', { validTo: '2026-12-25' })],
    ['of a guide not active',   price('off')],
    ['a second one of a guide who has one', price('a')],
  ])('%s', (_what, entry) => {
    const row = norway({ guides: [...THREE.map(id => guide(id)), guide('off', { active: false })], prices: [...others, entry] })
    expect(row).toMatchObject({ guides: 3, priceLists: 2, ready: false, blocking: [{ kind: 'price_lists', missing: 1, guides: links('c') }] })
  })

  it.each([['ending today', TODAY], ['of a coming season', '2027-09-30']])('while one %s counts', (_what, validTo) => {
    expect(norway({ prices: [...others, price('c', { validTo })] })).toMatchObject({ priceLists: 3, ready: true })
  })
})

describe('pages', () => {
  it('RED: a trip whose new page is off is not a trip page, and the gap leads to it', () => {
    const offer = page('offer', { kind: 'experience', slug: null, visible: false, offerActive: true })
    expect(norway({ pages: [HUB, offer] })).toMatchObject({ tripPage: false, ready: false, blocking: [{ kind: 'trip_page', pages: [{ id: 'offer', name: 'Page offer' }] }] })
    expect(norway({ pages: [HUB, { ...offer, visible: true }] })).toMatchObject({ tripPage: true, ready: true })
    // Switched on, but the offer itself is archived: its address shows nothing.
    expect(norway({ pages: [HUB, { ...offer, visible: true, offerActive: false }] })).toMatchObject({ tripPage: false })
  })

  it('/iceland/trips is Iceland\'s country page and, on its own, not a trip page', () => {
    const iceland = (...pages: ReadinessPage[]) => {
      const { countryPage, tripPage, blocking } = computeReadiness({ guides: [], prices: [], pages }, TODAY).find(c => c.country === 'Iceland')!
      return { countryPage, tripPage, gaps: blocking.map(g => g.kind).filter(k => k.endsWith('page')) }
    }
    const trips = page('trips', { hubSlug: 'iceland' })
    expect(iceland(trips)).toEqual({ countryPage: true, tripPage: false, gaps: ['trip_page'] })
    expect(iceland(trips, page('day-trips', { hubSlug: 'iceland' }))).toEqual({ countryPage: true, tripPage: true, gaps: [] })
    expect(iceland({ ...trips, visible: false }, page('day-trips', { hubSlug: 'iceland' }))).toEqual({ countryPage: false, tripPage: true, gaps: ['country_page'] })
    // The same for the Nordic countries (FA-7.25): /norway/trips takes over from /norway, and is no trip page.
    expect(norway({ pages: [HUB, page('trips', { visible: false }), TRIP] })).toMatchObject({ countryPage: true, tripPage: true })
    expect(norway({ pages: [{ ...HUB, visible: false }, page('trips')] })).toMatchObject({ countryPage: true, tripPage: false })
    // A page called "trips" of a country whose address does not move is a trip page like any other.
    const newZealand = computeReadiness({ guides: [], prices: [], pages: [page('trips', { hubSlug: 'new-zealand' })] }, TODAY).find(c => c.country === 'New Zealand')
    expect(newZealand).toMatchObject({ countryPage: false, tripPage: true })
  })
})

describe('countries', () => {
  it('Chile and Argentina are one row; Denmark, which has no pages at all, has a row with its gaps', () => {
    const rows = computeReadiness({
      guides: [guide('a', { country: 'Chile' }), guide('b', { country: 'Argentina' }), guide('dk', { country: 'Denmark' }), guide('none', { country: '' })],
      prices: [], pages: [page('patagonia', { kind: 'hub', slug: null, hubSlug: 'patagonia' })],
    }, TODAY)
    expect(rows.map(r => r.country)).toEqual(['Iceland', 'New Zealand', 'Patagonia', 'Norway', 'Sweden', 'Finland', 'Denmark'])
    expect(rows.map(r => r.guides)).toEqual([0, 0, 2, 0, 0, 0, 1])
    expect(rows[2].countryPage).toBe(true)
    expect(rows[6].blocking).toEqual([
      { kind: 'guides', missing: 2 }, { kind: 'price_lists', missing: 3, guides: links('dk') }, { kind: 'country_page', pages: [] }, { kind: 'trip_page', pages: [] },
    ])
  })
})

describe('asked for, not offered', () => {
  const guides = [guide('a', { country: 'Chile' }), guide('b', { country: 'Iceland' }), guide('gone', { country: 'Denmark', active: false })]
  it('a country without guides shows; Chile, Argentina, ours and a missing one do not', () => {
    expect(askedElsewhere(['Canada', 'Chile', 'Argentina', 'chile', 'Patagonia', 'Iceland', null, '', ' canada ', 'Other', 'Denmark'], guides))
      .toEqual([{ country: 'Canada', inquiries: 2 }, { country: 'Denmark', inquiries: 1 }, { country: 'Other', inquiries: 1 }])
  })
  it('none: an empty list', () => {
    expect(askedElsewhere(['Argentina', 'Iceland', null], guides)).toEqual([])
  })
})
