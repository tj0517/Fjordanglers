/**
 * Who gets into the panel (FA-A.03) and which sections they see (FA-A.04), against the real local Auth
 * and `profiles`. The only fakes are Next's request scope: `cookies()` is a jar the test owns,
 * `usePathname()` a constant. Sign-in, the proxy, the layout and the pages run unchanged and share that
 * jar, as they would in a browser. Each page's render function is wrapped in a spy, not replaced.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextRequest } from 'next/server'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())

vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string, options?: { maxAge?: number }) => {
      if (value === '' || options?.maxAge === 0) jar.delete(name)
      else jar.set(name, value)
    },
  }),
}))
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/inquiries',
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}))

const renders = vi.hoisted(() => new Map<unknown, ReturnType<typeof vi.fn>>())
vi.mock('@/lib/panel-page', async (original) => {
  const real = await original<typeof import('@/lib/panel-page')>()
  const spied = (wrap: typeof real.staffPage): typeof real.staffPage => (render) => {
    const spy = vi.fn(render)
    const page = wrap(spy)
    renders.set(page, spy)
    return page
  }
  return { staffPage: spied(real.staffPage), ownerPage: spied(real.ownerPage) }
})

import { signIn, signOut } from '@/actions/auth'
import { menuFor, openGroupsOf, SECTIONS } from '@/lib/sections'
import { safeNextPath } from '@/lib/safe-next'
import { proxy } from '@/proxy'
import PanelLayout from '@/app/(panel)/layout'
import AdsPage from '@/app/(panel)/ads/page'
import BlogPage from '@/app/(panel)/blog/page'
import BotSettingsPage from '@/app/(panel)/bot-settings/page'
import CarePage from '@/app/(panel)/care/page'
import DestinationsPage from '@/app/(panel)/destinations/page'
import EmailsPage from '@/app/(panel)/emails/page'
import FinancesPage from '@/app/(panel)/finances/page'
import GuidesPage from '@/app/(panel)/guides/page'
import InquiriesPage from '@/app/(panel)/inquiries/page'
import NewsletterPage from '@/app/(panel)/newsletter/page'
import NumbersPage from '@/app/(panel)/numbers/page'
import PagesPage from '@/app/(panel)/pages/page'
import QualityPage from '@/app/(panel)/quality/page'
import SeasonPagePage from '@/app/(panel)/season-page/page'
import ReviewsPage from '@/app/(panel)/reviews/page'
import TodayPage from '@/app/(panel)/today/page'
import WeekPage from '@/app/(panel)/week/page'

/** What Next hands every page: the address's query, empty here. */
type PageProps = { searchParams: Promise<Record<string, string>> }
const NO_QUERY: PageProps = { searchParams: Promise.resolve({}) }

const PAGES: Record<(typeof SECTIONS)[number]['href'], (props: PageProps) => Promise<ReactNode>> = {
  '/today': TodayPage,
  '/inquiries': InquiriesPage,
  '/care': CarePage,
  '/guides': GuidesPage,
  '/pages': PagesPage,
  '/season-page': SeasonPagePage,
  '/blog': BlogPage,
  '/reviews': ReviewsPage,
  '/emails': EmailsPage,
  '/newsletter': NewsletterPage,
  '/destinations': DestinationsPage,
  '/quality': QualityPage,
  '/week': WeekPage,
  '/finances': FinancesPage,
  '/ads': AdsPage,
  '/numbers': NumbersPage,
  '/bot-settings': BotSettingsPage,
}

const ORIGIN = 'https://admin.example'
const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }

let guide: RoleTestUser

beforeAll(async () => { guide = await createRoleTestUser('guide') })
afterAll(async () => { await guide.remove() })
beforeEach(() => { jar.clear(); renders.forEach(spy => spy.mockClear()) })

/** Runs an action that ends in redirect() and returns where it goes. */
async function redirectOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
  } catch (error) {
    const digest = error instanceof Error && 'digest' in error ? String(error.digest) : ''
    if (digest.startsWith('NEXT_REDIRECT;')) return digest.split(';')[2]
    throw error
  }
  throw new Error('expected a redirect')
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) data.set(name, value)
  return data
}

const submit = (fields: Record<string, string>) => signIn({ email: '', errors: {} }, form(fields))

function request(path: string) {
  const cookie = [...jar].map(([name, value]) => `${name}=${value}`).join('; ')
  return proxy(new NextRequest(`${ORIGIN}${path}`, { headers: { cookie } }))
}

/** The page's own render function: where a section reads its data. */
function renderOf(href: keyof typeof PAGES) {
  const spy = renders.get(PAGES[href])
  if (spy == null) throw new Error(`${href} is not exported through staffPage() or ownerPage()`)
  return spy
}

/** The browser remembers every group as open, so the whole menu of a role is in the markup. */
const openEveryGroup = () => jar.set('fa_nav_open', 'site.mail.money')

/** Links of the menu only: the Guides list has links of its own. */
const menuOf = (screen: string) =>
  [...(/<nav[\s\S]*?<\/nav>/.exec(screen)?.[0] ?? '').matchAll(/<a [^>]*href="([^"]+)"/g)].map(([, href]) => href)

/** The layout and the page as Next runs them: both, whatever the layout decides to show. */
async function open(href: keyof typeof PAGES) {
  const page = await PAGES[href](NO_QUERY)
  return { page: renderToStaticMarkup(page), screen: renderToStaticMarkup(await PanelLayout({ children: page })) }
}

describe('no session', () => {
  it.each(['/', ...SECTIONS.map(s => s.href), '/inquiries/abc', '/no-such-page', '/inquiries/photo.png', '/icon.png/x'])(
    '%s → sign-in, with the address to return to',
    async (path) => {
      const response = await request(path)

      expect(response.status).toBe(307)
      const target = new URL(response.headers.get('location') ?? '')
      expect(target.origin + target.pathname).toBe(`${ORIGIN}/login`)
      expect(target.searchParams.get('next')).toBe(path)
      expect(response.headers.get('x-robots-tag')).toBe('noindex')
    },
  )

  it('a forged session cookie is not a session', async () => {
    jar.set('sb-127-auth-token', 'base64-eyJhY2Nlc3NfdG9rZW4iOiJ4In0')
    expect((await request('/numbers')).headers.get('location')).toBe(`${ORIGIN}/login?next=%2Fnumbers`)
  })

  it('past the proxy, the layout still sends to sign-in and the page renders nothing', async () => {
    expect(await InquiriesPage({})).toBeNull()
    expect(await redirectOf(() => PanelLayout({ children: null }))).toBe('/login')
  })

  it('the sign-in page itself is served, noindex', async () => {
    const response = await request('/login?next=/guides')
    expect(response.status).toBe(200)
    expect(response.headers.get('location')).toBeNull()
    expect(response.headers.get('x-robots-tag')).toBe('noindex')
  })
})

describe('signing in', () => {
  it('goes back to the section asked for; without one, to Today', async () => {
    expect(await redirectOf(() => submit({ email: guide.email, password: guide.password, next: '/numbers' }))).toBe('/numbers')
    expect(await redirectOf(() => submit({ email: guide.email, password: guide.password }))).toBe('/today')
  })

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/inquiries?x=//evil.example', '/inquiries//evil.example', '/inquiries/abc?tab=//evil', '/inquiries/abc?tab=offer&x=1'])(
    'next=%s lands on Today — after the form and for someone already signed in',
    async (next) => {
      expect(await redirectOf(() => submit({ email: guide.email, password: guide.password, next }))).toBe('/today')
      const response = await request(`/login?next=${encodeURIComponent(next)}`)
      expect(response.headers.get('location')).toBe(`${ORIGIN}/today`)
    },
  )

  it('the link in a mail opens that card on its Offer tab, also when sign-in comes first', async () => {
    const card = '/inquiries/9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c01?tab=offer'
    const login = new URL((await request(card)).headers.get('location') ?? '')
    expect(login.searchParams.get('next')).toBe(card)
    expect(await redirectOf(() => submit({ email: guide.email, password: guide.password, next: card }))).toBe(card)
    // A query that is not a tab is dropped, the page stays.
    jar.clear()
    expect(new URL((await request('/inquiries/abc?tab=%2F%2Fevil&x=1')).headers.get('location') ?? '').searchParams.get('next')).toBe('/inquiries/abc')
  })

  it('a wrong password and an unknown address get the same answer and no session', async () => {
    const known = await submit({ email: guide.email, password: 'wrong' })
    const unknown = await submit({ email: 'nobody@seed.test', password: 'wrong' })

    expect(known.errors).toEqual({ form: 'Incorrect email or password. Please try again.' })
    expect(unknown.errors).toEqual(known.errors)
    expect(jar.size).toBe(0)
  })

  it('log out ends the session and returns to sign-in', async () => {
    await redirectOf(() => submit({ email: guide.email, password: guide.password }))
    expect((await request('/inquiries')).status).toBe(200)

    expect(await redirectOf(signOut)).toBe('/login')
    expect((await request('/inquiries')).headers.get('location')).toBe(`${ORIGIN}/login?next=%2Finquiries`)
  })
})

describe('signed in', () => {
  const cases: [string, () => { email: string; password: string }][] = [
    ['an account with the role guide', () => guide],
    ['angler@seed.test', () => ANGLER],
  ]
  it.each(cases)('%s → "No access" with log out, no menu, no section', async (_who, account) => {
    const { email, password } = account()
    await redirectOf(() => submit({ email, password }))

    const opened = await Promise.all(SECTIONS.map(async ({ label, href }) => ({ label, ...(await open(href)) })))
    for (const { label, page, screen } of opened) {
      expect(page).toBe('')
      expect(screen).toContain('No access')
      expect(screen).toContain('Log out')
      expect(screen).not.toContain(label)
      expect(screen).not.toContain('Nothing here yet.')
      expect(screen).not.toContain('<nav')
    }
    for (const { href } of SECTIONS) expect(renderOf(href)).not.toHaveBeenCalled()
  })

  it('staff@seed.test → thirteen sections in the menu with every group open, without the owner\'s', async () => {
    await redirectOf(() => submit(STAFF))
    openEveryGroup()

    const { page, screen } = await open('/inquiries')
    expect(menuOf(screen)).toEqual(['/today', '/inquiries', '/care', '/guides', '/pages', '/season-page', '/blog', '/reviews', '/emails', '/newsletter', '/destinations', '/quality', '/bot-settings'])
    for (const { label } of SECTIONS.filter(s => s.ownerOnly)) expect(screen).not.toContain(`>${label}<`)
    expect(page).toContain('>Inquiries</h1>')
    for (const [href, text] of [['/today', 'Offers to prepare'], ['/care', 'Na dziś'], ['/bot-settings', 'href="/bot-settings/import"'], ['/guides', 'Search by name'], ['/pages', 'Country settings'], ['/season-page', 'Pick your month'], ['/blog', 'New post'], ['/reviews', 'New review'], ['/emails', 'Inquiry received'], ['/newsletter', 'New newsletter'], ['/destinations', 'Asked for, not offered'], ['/quality', 'Ask for a review']] as const) {
      expect((await open(href)).page).toContain(text)
    }
  })

  it.each(['/week', '/finances', '/ads', '/numbers'] as const)('RED: staff@seed.test on %s → "No access", and the page\'s render function never runs', async (href) => {
    await redirectOf(() => submit(STAFF))
    openEveryGroup()

    const { page, screen } = await open(href)
    expect(page).toContain('>No access</h1>')
    expect(page).not.toContain('Only for the owner')
    expect(menuOf(screen)).toHaveLength(13)
    expect(renderOf(href)).not.toHaveBeenCalled()
  })

  it.each([['staff', STAFF, '/inquiries'], ['admin', ADMIN, '/numbers']] as const)(
    'a page opened by %s gets that person\'s id to pass on to writes',
    async (_role, account, href) => {
      await redirectOf(() => submit(account))
      await open(href)
      const ids = { [STAFF.email]: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03', [ADMIN.email]: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
      expect(renderOf(href)).toHaveBeenCalledExactlyOnceWith(NO_QUERY, expect.objectContaining({ userId: ids[account.email] }))
    },
  )

  it('admin@seed.test → the menu and every section', async () => {
    await redirectOf(() => submit(ADMIN))
    openEveryGroup()

    const opened = await Promise.all(SECTIONS.map(async ({ label, href }) => ({ label, ...(await open(href)) })))
    for (const { label, page, screen } of opened) {
      // Week carries its days in the title.
      expect(page).toContain(label === 'Week' ? '>Week ' : `>${label}</h1>`)
      expect(page).toContain({ Today: 'Ready to send', Inquiries: 'Waiting for us', Opieka: 'Na dziś', Guides: 'Search by name', Pages: 'Country settings', '2027 page': 'Pick your month', Blog: 'New post', Reviews: 'New review', Emails: 'Inquiry received', Newsletter: 'New newsletter', Destinations: 'Asked for, not offered', Quality: 'Ask for a review', 'Bot settings': 'Import conversations', Week: 'Ads vs earnings', Finances: 'Month by month', Ads: 'Not assigned', Numbers: 'Conversion from previous stage' }[label as string])
      expect(menuOf(screen)).toEqual(SECTIONS.map(s => s.href))
      expect(screen).not.toContain('No access')
    }
  })
})

describe('the groups of the menu', () => {
  const buttons = (screen: string) => [...screen.matchAll(/<button[^>]*aria-expanded="(true|false)"[^>]*>(?:<svg.*?<\/svg>)?([^<]*)/g)].map(([, open, label]) => [label, open === 'true'])

  it('closed at first, opened by what the browser remembers, already in the server\'s answer', async () => {
    await redirectOf(() => submit(ADMIN))
    const first = (await open('/inquiries')).screen
    expect(buttons(first)).toEqual([['Site', false], ['Mail', false], ['Money', false]])
    expect(menuOf(first)).toEqual(['/today', '/inquiries', '/care', '/guides', '/bot-settings'])

    jar.set('fa_nav_open', 'mail')
    const later = (await open('/inquiries')).screen
    expect(buttons(later)).toEqual([['Site', false], ['Mail', true], ['Money', false]])
    expect(menuOf(later)).toEqual(['/today', '/inquiries', '/care', '/guides', '/emails', '/newsletter', '/bot-settings'])
  })

  it('RED: what a cookie holds is only compared with the names of our groups', async () => {
    expect(openGroupsOf('money.site')).toEqual(['site', 'money'])
    for (const bad of [undefined, '', '1', 'MONEY', 'owner', '__proto__.constructor.toString', '<img src=x onerror=alert(1)>', 'site,money', 'x'.repeat(10_000)]) expect(openGroupsOf(bad)).toEqual([])
    await redirectOf(() => submit(STAFF))
    jar.set('fa_nav_open', 'money.week.<script>alert(1)</script>')
    const { screen } = await open('/inquiries')
    expect(buttons(screen)).toEqual([['Site', false], ['Mail', false], ['Money', true]])
    expect(menuOf(screen)).toEqual(['/today', '/inquiries', '/care', '/guides', '/destinations', '/quality', '/bot-settings'])
    expect(screen).not.toContain('alert(1)')
  })

  it('every section stands in the menu once, the ones of a group together, and sign-in may return to each', () => {
    const items = menuFor('admin')
    expect(items.flatMap(item => (item.group == null ? [item.section] : item.sections))).toEqual(SECTIONS)
    expect(items.map(item => item.group ?? item.section.label)).toEqual(['Today', 'Inquiries', 'Opieka', 'Guides', 'site', 'mail', 'money', 'Bot settings'])
    for (const { href } of SECTIONS) expect(safeNextPath(href)).toBe(href)
  })
})

describe('missing configuration', () => {
  it.each(['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'])('without %s every address answers 503, never content', async (name) => {
    vi.stubEnv(name, '')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      for (const path of ['/', ...SECTIONS.map(s => s.href), '/login']) {
        const response = await request(path)
        expect(response.status).toBe(503)
        expect(response.headers.get('x-middleware-next')).toBeNull()
      }
    } finally {
      vi.unstubAllEnvs()
      vi.restoreAllMocks()
    }
  })
})
