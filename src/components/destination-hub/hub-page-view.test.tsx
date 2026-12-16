// @vitest-environment jsdom
/**
 * FA-7.14 — the country hub drawn from its page built from sections. The page fixture is what the
 * migration 20261216030000 writes for a hub (same types, order, words); the live data is the hub
 * fixture (./hub.fixture.ts) served through a mocked src/lib/supabase/landing-hub.ts.
 *
 * The sections are async Server Components, so the page is rendered the way Next renders it on the
 * server (react-dom/static `prerender`) and the HTML is read back into the DOM.
 *
 * Carries over every case of the old view's test (destination-hub-view.test.tsx, deleted with the
 * view) and adds: the words come from the sections; `{place}`; the funnel markers and anchors on the
 * real markup; picked guides and articles; a hidden section in the preview only.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prerender } from 'react-dom/static'
import type { ReactNode } from 'react'
import type { DestinationHubData } from '@/lib/supabase/queries'
import type { BlogPostSummary } from '@/lib/blog/post'
import type { LandingPage, LandingSection } from '@/lib/landing/page'

const live = vi.hoisted(() => ({
  data: null as DestinationHubData | null,
  picked: [] as { id: string; slug: string | null; name: string; avatarUrl: string | null; tagline: string | null }[],
}))

vi.mock('@/lib/supabase/landing-hub', () => ({
  hubSlugOfPage: async (pageSlug: string) => {
    const first = pageSlug.split('/')[0] ?? ''
    return ['norway', 'new-zealand', 'patagonia', 'iceland', 'sweden', 'finland'].includes(first) ? first : null
  },
  hubLiveData: async () => live.data,
  hubGuidesByIds: async (ids: readonly string[]) => live.picked.filter(g => ids.includes(g.id)),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/' }))
vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))

import HubPageView from './hub-page-view'
import LandingPageView from '@/components/landing/landing-page-view'
import { completeHub, emptyHub } from './hub.fixture'
import { monthRange } from '@/lib/hubs/months'

async function html(node: ReactNode): Promise<HTMLElement> {
  const { prelude } = await prerender(<>{node}</>)
  const text = await new Response(prelude).text()
  const root = document.createElement('div')
  root.innerHTML = text
  return root
}

let n = 0
const section = (type: string, over: Partial<LandingSection> = {}): LandingSection => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, type, position: n, visible: true, background: 'cream',
  eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [], ...over,
})

/** What the migration writes for New Zealand (the fixture's group). */
const hubSections = (): LandingSection[] => [
  section('hub_offers', { eyebrow: 'Trips', heading: 'Guided fishing trips in New Zealand' }),
  section('hub_season', { eyebrow: 'When to go', heading: 'The fishing season in New Zealand', body: 'Fixture season note.' }),
  section('hub_guides', { eyebrow: 'Who takes you out', heading: 'Your guides', subtitle: 'You talk to the guide who takes you out.' }),
  section('step_cards', { eyebrow: 'Booking', heading: 'How it works', items: [
    { title: 'Tell us your dates', text: 'Dates, group size, what you want to catch.' },
    { title: 'We check with the guide', text: 'We come back with availability and a price within two business days.' },
    { title: 'Deposit once dates are confirmed', text: 'You pay nothing to ask.' },
  ] }),
  section('hub_reviews'),
  section('hub_articles', { eyebrow: 'Journal', heading: 'Read before you go' }),
  section('faq', { background: 'grain', eyebrow: 'FAQ', heading: 'Questions about fishing in New Zealand', subtitle: 'Answers come from the guides who run these trips.', items: [{ question: 'Fixture question?', answer: 'Fixture answer.' }] }),
  section('hub_destinations', { eyebrow: 'Destinations', heading: 'More destinations' }),
  section('hub_plan', { eyebrow: 'Plan your trip', heading: 'Tell us your dates for {place}', subtitle: 'Dates, group size, what you want to catch. We come back with availability and a price within two business days.', items: [{ label: 'Plan your trip', href: '/trips' }] }),
]

const page = (over: Partial<LandingPage> = {}): LandingPage => ({
  id: 'p-nz', kind: 'hub', hubSlug: 'new-zealand', slug: null,
  metaTitle: 'New Zealand Fly Fishing Trips', metaDescription: 'Fixture description.',
  h1: 'New Zealand Fly Fishing Trips', heroDescription: 'Fixture intro text.', heroGallery: [],
  cta: { label: 'Plan your trip', href: '/trips' }, visible: true, updatedAt: '', sections: hubSections(),
  refs: { guides: {}, offers: {}, testimonial: null, waters: [] },
  ...over,
})

const view = (data: DestinationHubData, over: Partial<LandingPage> = {}, preview = false) => {
  live.data = data
  return html(<HubPageView page={page(over)} data={data} place="New Zealand" preview={preview} />)
}

const order = (root: HTMLElement) =>
  [...root.querySelectorAll('[data-section], [data-block], [data-section-type="step_cards"]')]
    .map(el => el.getAttribute('data-section') ?? el.getAttribute('data-block') ?? el.getAttribute('data-section-type'))
const headings = (root: HTMLElement) => [...root.querySelectorAll('h2')].map(h => h.textContent?.trim() ?? '')

const article = (slug: string): BlogPostSummary => ({
  slug, title: `Article ${slug}`, description: 'Fixture description.', imageUrl: '/hub/iceland.jpg', imageAlt: '',
  category: 'Seasons', country: 'New Zealand', publishedAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z', readMinutes: 4,
})
const guides: DestinationHubData['guides'] = [
  { id: '11111111-1111-1111-1111-111111111111', slug: 'fixture-guide', name: 'Fixture Guide', avatarUrl: null, tagline: 'Fixture tagline.' },
  { id: '22222222-2222-2222-2222-222222222222', slug: null, name: 'No Slug Guide', avatarUrl: null, tagline: null },
]
const testimonial: NonNullable<DestinationHubData['testimonial']> = {
  id: 't1', quote: 'Fixture testimonial.', authorName: 'Marek', authorCountry: 'PL', tripCountry: 'New Zealand',
  rating: 5, photoUrl: null, photoLayout: 'horizontal', source: 'trustpilot', sourceUrl: 'https://www.trustpilot.com/reviews/fixture',
}

beforeEach(() => { live.picked = [] })

describe('HubPageView — a complete hub', () => {
  it('draws every block in the old view’s order, with the words from the sections', async () => {
    const root = await view({ ...completeHub(), guides, articles: [article('a')] })
    expect(order(root)).toEqual(['hero', 'trips', 'season', 'guides', 'step_cards', 'reviews', 'articles', 'faq', 'destinations', 'plan'])
    expect(headings(root)).toEqual([
      'Guided fishing trips in New Zealand', 'The fishing season in New Zealand', 'Your guides', 'How it works',
      'Read before you go', 'Questions about fishing in New Zealand', 'More destinations', 'Tell us your dates for New Zealand',
    ])
    expect(root.querySelector('h1')?.textContent).toBe('New Zealand Fly Fishing Trips')
    expect(root.textContent).toContain('Fixture intro text.')
    expect(root.textContent).toContain('Fixture season note.')
    expect(root.innerHTML).not.toContain('{place}')
  })

  it('FA-1.66 (tj 2026-12-16): the funnel markers are exactly season / trips / faq / reviews, each with its anchor', async () => {
    const root = await view(completeHub())
    const marked = [...root.querySelectorAll('[data-section]')].map(el => `${el.getAttribute('data-section')}#${el.id}`)
    expect(marked.sort()).toEqual(['faq#faq', 'reviews#reviews', 'season#season', 'trips#trips'])
  })

  it('keeps the hub’s photo backgrounds: season, guides, FAQ and plan each on their own photo', async () => {
    const root = await view({ ...completeHub(), guides })
    expect(root.querySelector('[data-section="season"]')?.className).toMatch(/iceland/)
    expect(root.querySelector('[data-block="guides"]')?.className).toMatch(/guide/)
    expect(root.querySelector('[data-section="faq"]')?.className).toMatch(/finland/)
    expect(root.querySelector('[data-block="plan"]')?.className).toMatch(/fjord/)
  })

  it('the hero facts are computed from the hub data, each only when known', async () => {
    const root = await view(completeHub())
    const facts = [...root.querySelectorAll('[data-testid="hub-facts"] > div')].map(d => `${d.querySelector('dt')?.textContent}=${d.querySelector('dd')?.textContent}`)
    expect(facts).toEqual(['Season=October to April', 'Best months=December to February', 'Species=Rainbow Trout, Brown Trout, Kingfish', 'Guides=3', 'Trips from=NZ$1,320'])
  })

  it('a card shows its price and links to its offer page', async () => {
    const root = await view(completeHub())
    const cards = [...root.querySelectorAll('[data-testid="hub-cards"] > article')]
    expect(cards.map(c => c.id)).toEqual(['slug-a', 'slug-b', 'slug-c'])
    expect(cards[2]!.querySelector('[data-testid="hub-card-price"]')?.textContent).toBe('Price on request')
    expect([...cards[0]!.querySelectorAll('a')].every(a => a.getAttribute('href') === '/experiences/slug-a')).toBe(true)
  })

  it('the season bar marks peak, in-season and closed months', async () => {
    const root = await view(completeHub())
    const states = [...root.querySelectorAll('[data-month-state]')].map(el => el.getAttribute('data-month-state'))
    expect(states).toEqual(['peak', 'peak', 'season', 'season', 'closed', 'closed', 'closed', 'closed', 'closed', 'season', 'season', 'peak'])
  })

  it('the FAQ is one <details> per question, the first one open; no contact button (tj D4)', async () => {
    const root = await view(completeHub())
    const items = [...root.querySelectorAll<HTMLDetailsElement>('[data-section="faq"] details')]
    expect(items).toHaveLength(1)
    expect(items[0]!.open).toBe(true)
    expect(root.querySelector('a[href^="mailto:"], a[href^="https://wa.me"]')).toBeNull()
  })

  it('the hero buttons: the page’s CTA, and "Browse trips" only when there are trips', async () => {
    const withTrips = await view(completeHub())
    expect([...withTrips.querySelectorAll('#page-hero a')].map(a => a.getAttribute('href'))).toEqual(['/', '/trips', '/trips', '#trips'])
    const noTrips = await view({ ...completeHub(), offers: [] })
    expect([...noTrips.querySelectorAll('#page-hero a')].map(a => a.getAttribute('href'))).toEqual(['/', '/trips', '/trips'])
  })

  it('tj D1: the hero photo is the page’s first gallery photo, then the newest offer photo, then the default', async () => {
    const src = async (data: DestinationHubData, over: Partial<LandingPage> = {}) =>
      decodeURIComponent((await view(data, over)).querySelector('#page-hero img')?.getAttribute('src') ?? '')
    const gallery = [{ path: 'new-zealand/_hub/a.jpg', alt: 'River', url: '/hub/norway.jpg', focus: 'center 30%' }] as unknown as LandingPage['heroGallery']
    expect(await src({ ...completeHub(), ogImage: '/hub/sweden.jpg' }, { heroGallery: gallery })).toContain('/hub/norway.jpg')
    expect(await src({ ...completeHub(), ogImage: '/hub/sweden.jpg' })).toContain('/hub/sweden.jpg')
    expect(await src(completeHub())).toContain('/hub/canyon.jpg')
  })

  it('FA-1.65: there is no inquiry form on the hub', async () => {
    expect((await view(completeHub())).querySelector('form')).toBeNull()
  })
})

describe('HubPageView — the FAQ in the hub’s own look (tj 2026-12-16)', () => {
  it('the heading column is at most 360 px and the heading 38 px, as before the CMS', async () => {
    const root = await view(completeHub())
    const column = root.querySelector('[data-section="faq"] .max-w-\\[360px\\]')
    expect(column).not.toBeNull()
    expect(column!.querySelector('h2')?.getAttribute('style')).toContain('clamp(28px, 4vw, 38px)')
    expect(column!.textContent).toContain('Answers come from the guides who run these trips.')
    expect(root.querySelectorAll('[data-section="faq"] details')).toHaveLength(1)
  })

  it('an Iceland page’s FAQ keeps the shared renderer’s look (unchanged)', async () => {
    live.data = completeHub()
    const faq = section('faq', { heading: 'Questions', items: [{ question: 'Q?', answer: 'A.' }] })
    const root = await html(<LandingPageView page={page({ kind: 'page', hubSlug: 'iceland', slug: 'example', sections: [faq], heroStyle: 'gallery' })} />)
    expect(root.querySelector('.max-w-\\[360px\\]')).toBeNull()
    expect(root.querySelector('.flex-\\[1_1_260px\\] h2')?.textContent).toBe('Questions')
  })
})

describe('HubPageView — empty live data (red proof: no empty heading)', () => {
  it('draws hero + cards + steps + other destinations + plan, nothing else', async () => {
    const root = await view(emptyHub(), { sections: hubSections().filter(s => s.type !== 'faq') })
    expect(order(root)).toEqual(['hero', 'trips', 'step_cards', 'destinations', 'plan'])
    expect(headings(root)).toEqual(['Guided fishing trips in New Zealand', 'How it works', 'More destinations', 'Tell us your dates for New Zealand'])
  })

  it('the hero shows only the facts it knows; none at all without guides and price', async () => {
    expect((await view(emptyHub())).querySelector('[data-testid="hub-facts"]')?.textContent).toBe('Guides2')
    expect((await view({ ...emptyHub(), guideCount: 0 })).querySelector('[data-testid="hub-facts"]')).toBeNull()
  })

  it('a hub section with no live data leaves no empty item in the column', async () => {
    const root = await view(emptyHub(), { sections: hubSections().filter(s => s.type !== 'faq') })
    expect([...root.querySelectorAll('main > *')].every(el => el.innerHTML.trim() !== '')).toBe(true)
  })
})

describe('HubPageView — the angler quote (hub_reviews, tj D3)', () => {
  it('reviews present: the newest review, even when a testimonial is passed', async () => {
    const root = await view({ ...completeHub(), testimonial })
    expect(root.querySelector('[data-section="reviews"] blockquote')?.textContent).toBe('Fixture review.')
  })

  it('FA-1.69: no reviews — the testimonial in their place', async () => {
    const root = await view({ ...emptyHub(), testimonial })
    expect(root.querySelector('[data-section="reviews"] blockquote')?.textContent).toBe('Fixture testimonial.')
    expect(root.querySelector('[data-section="reviews"] figcaption')?.textContent).toBe('Marek, Poland')
  })
})

describe('HubPageView — guides and articles: automatic or picked', () => {
  it('FA-1.86: a guide links to /guides/<slug>; a guide without a slug is shown without any link', async () => {
    const root = await view({ ...completeHub(), guides })
    const block = root.querySelector('[data-block="guides"]')!
    expect([...block.querySelectorAll('a[href^="/guides/"]')].map(a => a.getAttribute('href'))).toEqual(['/guides/fixture-guide'])
    expect(block.innerHTML).not.toMatch(/\/guides\/(null|undefined)/)
    expect(block.textContent).toContain('Fixture tagline.')
  })

  it('picked guides: only those, in the picked order — not the automatic list', async () => {
    live.picked = [{ id: '33333333-3333-4333-8333-333333333333', slug: 'picked-guide', name: 'Picked Person', avatarUrl: null, tagline: 'Picked.' }]
    const sections = hubSections().map(s => s.type === 'hub_guides' ? { ...s, items: [{ guide_id: '33333333-3333-4333-8333-333333333333' }] } : s)
    const root = await view({ ...completeHub(), guides }, { sections })
    expect([...root.querySelectorAll('[data-block="guides"] a[href^="/guides/"]')].map(a => a.getAttribute('href'))).toEqual(['/guides/picked-guide'])
  })

  it('automatic articles: at most the three newest, each linking to its post', async () => {
    const root = await view({ ...completeHub(), articles: ['a', 'b', 'c', 'd'].map(article) })
    expect([...root.querySelectorAll('[data-block="articles"] h3 a')].map(a => a.getAttribute('href'))).toEqual(['/blog/a', '/blog/b', '/blog/c'])
    expect(root.querySelector('[data-block="articles"]')?.textContent).toContain('All New Zealand articles')
  })

  it('picked articles: only the published ones picked (from the page refs), in order', async () => {
    const id = '44444444-4444-4444-8444-444444444444'
    const sections = hubSections().map(s => s.type === 'hub_articles' ? { ...s, items: [{ post_id: id }, { post_id: '55555555-5555-4555-8555-555555555555' }] } : s)
    const refs = { guides: {}, offers: {}, testimonial: null, waters: [], posts: { [id]: article('picked') } }
    const root = await view({ ...completeHub(), articles: ['a', 'b'].map(article) }, { sections, refs })
    expect([...root.querySelectorAll('[data-block="articles"] h3 a')].map(a => a.getAttribute('href'))).toEqual(['/blog/picked'])
  })

  it('no guides and no articles — neither block, no heading', async () => {
    const root = await view(completeHub())
    expect(root.querySelector('[data-block="guides"]')).toBeNull()
    expect(root.querySelector('[data-block="articles"]')).toBeNull()
    expect(root.textContent).not.toContain('Your guides')
    expect(root.textContent).not.toContain('Read before you go')
  })
})

describe('HubPageView — preview', () => {
  it('marks a hidden section and says the page is hidden; the public view never gets hidden sections', async () => {
    const sections = hubSections().map(s => s.type === 'hub_destinations' ? { ...s, visible: false } : s)
    const root = await view(completeHub(), { sections, visible: false }, true)
    expect(root.textContent).toContain('Admin preview — this page is hidden: the public gets a 404')
    expect(root.textContent).toContain('Hidden section')
  })
})

describe('{place} in a shared section (tj D2)', () => {
  const plan = section('hub_plan', { eyebrow: 'Plan your trip', heading: 'Tell us your dates for {place}', items: [{ label: 'Plan your trip', href: '/trips' }] })

  it('Patagonia — a hub of two countries — reads "Patagonia"', async () => {
    const root = await view(completeHub(), { hubSlug: 'patagonia', sections: [plan] })
    expect(headings(root)).toEqual(['Tell us your dates for Patagonia'])
  })

  it('on an Iceland page (kind page, /iceland/example) the page’s hub: "Iceland"', async () => {
    live.data = completeHub()
    const icelandPage = page({ kind: 'page', hubSlug: 'iceland', slug: 'example', sections: [plan], heroStyle: 'gallery' })
    const root = await html(<LandingPageView page={icelandPage} />)
    expect([...root.querySelectorAll('h2')].map(h => h.textContent)).toContain('Tell us your dates for Iceland')
    expect(root.innerHTML).not.toContain('{place}')
  })
})

describe('monthRange', () => {
  it('reads runs, a season across the new year, gaps and the whole year', () => {
    expect(monthRange([4, 5, 6, 7, 8, 9])).toBe('April to September')
    expect(monthRange([10, 11, 12, 1, 2, 3, 4])).toBe('October to April')
    expect(monthRange([5, 6, 9])).toBe('May to June, September')
    expect(monthRange([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toBe('All year')
    expect(monthRange([])).toBeNull()
  })
})
