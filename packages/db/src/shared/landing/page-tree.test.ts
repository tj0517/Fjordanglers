import { describe, expect, it } from 'vitest'
import type { LandingPageKind } from './page'
import { pageStateText, pageTree } from './page-tree'

const page = (kind: LandingPageKind, hubSlug: string, h1: string) => ({ kind, hubSlug, h1 })

describe('pageTree', () => {
  it('every country in the site’s order, its hub page on top, the rest by title', () => {
    const tree = pageTree([
      page('experience', 'patagonia', 'Zeta'),
      page('page', 'patagonia', 'Loose'),
      page('hub', 'patagonia', 'Patagonia'),
      page('experience', 'patagonia', 'Alfa'),
      page('page', 'iceland', 'Day trips'),
    ])
    expect(tree.map(c => c.name)).toEqual(['Patagonia', 'Iceland', 'Norway', 'Sweden', 'Finland', 'New Zealand'])
    expect(tree.slice(0, 3).map(c => c.pages.map(p => p.h1))).toEqual([['Patagonia', 'Alfa', 'Loose', 'Zeta'], ['Day trips'], []])
  })

  it('a page of an unknown hub is not lost', () => {
    expect(pageTree([page('page', 'atlantis', 'C')]).at(-1)).toMatchObject({ slug: 'atlantis', pages: [{ h1: 'C' }] })
  })
})

it('an offer’s page is never called hidden', () => {
  const texts = (['page', 'hub', 'experience'] as const).map(kind => [true, false].map(visible => pageStateText({ kind, visible })))
  expect(texts).toEqual([['Visible', 'Hidden'], ['Visible', 'Hidden'], ['New version on the site', 'Old version on the site']])
  for (const visible of [true, false]) {
    expect(pageStateText({ kind: 'experience', visible, redirectsTo: { path: '/norway/a' } })).toBe('This address now redirects to /norway/a.')
  }
})
