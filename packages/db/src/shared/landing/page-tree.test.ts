import { describe, expect, it } from 'vitest'
import type { LandingPageKind } from './page'
import { pageStateText, pageTree } from './page-tree'

const page = (kind: LandingPageKind, hubSlug: string, h1: string, location: string | null = null) => ({ kind, hubSlug, h1, location })

describe('pageTree', () => {
  it('every country in the site’s order, its hub page on top, locations by name, no location last', () => {
    const tree = pageTree([
      page('experience', 'patagonia', 'Zeta', 'Río Negro'),
      page('page', 'patagonia', 'Loose'),
      page('hub', 'patagonia', 'Patagonia'),
      page('experience', 'patagonia', 'Alfa', 'Río Negro'),
      page('experience', 'patagonia', 'Beta', 'Chubut'),
      page('page', 'iceland', 'Day trips'),
    ])
    expect(tree.map(c => c.name)).toEqual(['Patagonia', 'Iceland', 'Norway', 'Sweden', 'Finland', 'New Zealand'])
    const [patagonia, iceland, norway] = tree
    expect(patagonia).toMatchObject({ count: 5, hubPages: [{ h1: 'Patagonia' }] })
    expect(patagonia!.locations.map(l => [l.name, l.pages.map(p => p.h1)])).toEqual([
      ['Chubut', ['Beta']], ['Río Negro', ['Alfa', 'Zeta']], [null, ['Loose']],
    ])
    expect(iceland).toMatchObject({ count: 1, hubPages: [], locations: [{ name: null }] })
    expect(norway).toMatchObject({ count: 0, locations: [] })
  })

  it('names that differ in one character stay two locations; a page of an unknown hub is not lost', () => {
    const tree = pageTree([page('page', 'norway', 'A', 'Finnmark'), page('page', 'norway', 'B', 'finnmark'), page('page', 'atlantis', 'C')])
    expect(tree.find(c => c.slug === 'norway')!.locations).toHaveLength(2)
    expect(tree.at(-1)).toMatchObject({ slug: 'atlantis', count: 1 })
  })
})

it('an offer’s page is never called hidden', () => {
  const texts = (['page', 'hub', 'experience'] as const).map(kind => [true, false].map(visible => pageStateText({ kind, visible })))
  expect(texts).toEqual([['Visible', 'Hidden'], ['Visible', 'Hidden'], ['New version on the site', 'Old version on the site']])
  for (const visible of [true, false]) {
    expect(pageStateText({ kind: 'experience', visible, redirectsTo: { path: '/norway/a' } })).toBe('This address now redirects to /norway/a.')
  }
})
