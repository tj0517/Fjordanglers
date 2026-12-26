import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { blankStartingSections, copiedSections, offerStartingSections, pageSlugFrom, pageSlugProblem, RESERVED_PAGE_SLUGS, titleFromSlug, type SectionContent } from './new-page'
import { sectionSchema } from './section-types'
import { SHARED_SECTION_IDS } from './shared-section-types'

const OFFER = '11111111-1111-4111-8111-111111111111'
const GUIDE = '22222222-2222-4222-8222-222222222222'
const s = (type: string, position: number, own: Partial<SectionContent> = {}): SectionContent => ({
  type, position, visible: true, background: 'cream', shared_section_id: null,
  eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [], form_texts: {}, ...own,
})
const types = (list: SectionContent[]) => list.map(x => x.type)

describe('the address', () => {
  it.each(['', 'Trout', 'trout--week', '-trout', 'trout week', 'a/b', 'żaba', 'x'.repeat(61), 'preview'])('RED: refuses “%s”', slug => {
    expect(pageSlugProblem(slug)).not.toBeNull()
  })
  it.each(['trout-week', '2027', 'x'.repeat(60)])('takes “%s”', slug => { expect(pageSlugProblem(slug)).toBeNull() })

  it('every route of its own under a hub is reserved', () => {
    const folder = resolve(__dirname, '../../../../../apps/web/src/app/(hub)/[destination]')
    const routes = readdirSync(folder, { withFileTypes: true }).filter(f => f.isDirectory() && !/^[[(_@]/.test(f.name)).map(f => f.name)
    expect(routes.length).toBeGreaterThan(0)
    expect(routes.filter(r => !RESERVED_PAGE_SLUGS.includes(r))).toEqual([])
  })

  it('is suggested from an offer’s slug, and is then valid', () => {
    expect(pageSlugFrom('fly-fishing-across-punta-arenas-tierra-del-fuego--torres-del-paine')).toBe('fly-fishing-across-punta-arenas-tierra-del-fuego-torres-del')
    for (const slug of ['a--b', 'x'.repeat(80), 'short']) expect(pageSlugProblem(pageSlugFrom(slug))).toBeNull()
  })
  it('gives a blank page its title', () => { expect(titleFromSlug('trout-week')).toBe('Trout week') })
})

describe('starting sections', () => {
  it('an offer’s set passes the editor’s schemas once it has a guide; a blank one waits for its rows', () => {
    const start = offerStartingSections({ currency: 'PLN' })
    expect(types(start)).toEqual(['offer_summary', 'guide_portraits', 'offer_prices', 'step_cards', 'faq', 'inquiry_form'])
    // The shared ones hold no texts here: their words are the shared sections' (FA-7.25).
    expect(start.filter(x => x.shared_section_id != null).map(x => [x.type, x.shared_section_id])).toEqual([
      ['guide_portraits', SHARED_SECTION_IDS.guides], ['step_cards', SHARED_SECTION_IDS.booking], ['faq', SHARED_SECTION_IDS.faq],
    ])
    for (const x of start.filter(s => s.shared_section_id == null || s.type === 'guide_portraits')) {
      const items = x.type === 'guide_portraits' ? [{ guide_id: GUIDE }] : x.items
      expect([x.type, sectionSchema(x.type, 'page')?.safeParse({ ...x, items }).error]).toEqual([x.type, undefined])
    }
    expect(types(blankStartingSections())).toEqual(['offer_summary', 'guide_portraits', 'step_cards', 'faq', 'inquiry_form'])
  })
})

describe('copiedSections', () => {
  const source = [
    s('offer_summary', 5, { items: [{ price_from_cents: 9000, currency: 'ISK' }] }),
    s('guide_portraits', 10, { heading: 'Guides', items: [{ guide_id: GUIDE }] }),
    s('price_list', 20, { heading: 'Iceland prices', background: 'grain', items: [{ label: 'Day', amount_cents: 1 }] }),
    s('inquiry_form', 30, { items: [{ label: 'Classic', offer_id: OFFER }] }),
    s('faq', 40, { shared_section_id: GUIDE }),
  ]

  it('prices stay as typed, the offer’s table becomes an empty list, pointers go, shared stays shared', () => {
    const copy = copiedSections([...source, s('offer_prices', 50, { heading: 'Price' })], null)
    expect(types(copy)).toEqual(['offer_summary', 'guide_portraits', 'price_list', 'inquiry_form', 'faq', 'price_list'])
    expect(copy.map(x => x.position)).toEqual([0, 1, 2, 3, 4, 5])
    expect(copy[0]?.items).toEqual([{ price_from_cents: 9000, currency: 'ISK' }])
    expect(copy[1]?.items).toEqual([{ guide_id: GUIDE }])
    expect(copy[2]).toMatchObject({ heading: 'Iceland prices', items: [{ label: 'Day', amount_cents: 1 }] })
    expect(copy[3]?.items).toEqual([{ label: 'Classic', offer_id: null }])
    expect(copy[4]?.shared_section_id).toBe(GUIDE)
    expect(copy[5]).toMatchObject({ heading: 'Price', items: [] })
  })

  it('from an offer’s page: a shared “Your guides” with nobody in it gets the offer’s guides and stays shared; one with people is left alone', () => {
    const shared = [s('guide_portraits', 0, { shared_section_id: GUIDE })]
    expect(copiedSections(shared, [OFFER])[0]).toMatchObject({ shared_section_id: GUIDE, items: [{ guide_id: OFFER }] })
    expect(copiedSections(shared, [OFFER], new Set([GUIDE]))[0]).toMatchObject({ shared_section_id: GUIDE, items: [] })
  })

  it('from an offer’s page: its guides where nobody is chosen, and not the price that page never showed', () => {
    const copy = copiedSections([...source, s('guide_portraits', 60)], [OFFER])
    expect(copy[0]?.items).toEqual([{ price_from_cents: null, currency: 'ISK' }])
    expect(copy.filter(x => x.type === 'guide_portraits').map(x => x.items)).toEqual([[{ guide_id: GUIDE }], [{ guide_id: OFFER }]])
  })
})
