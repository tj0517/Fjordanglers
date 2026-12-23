// @vitest-environment jsdom
/**
 * FA-M.14 — guide panel fixes after the first real test: the (i) banner on each page, the calendar
 * without the season-range banner, the logo in the sidenav, and reading a pasted invite link.
 */
import { readFileSync } from 'node:fs'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup, fireEvent, within } from '@testing-library/react'

const h = vi.hoisted(() => ({
  pathname: '/dashboard/trips',
  setAvailability: vi.fn(async () => ({ success: true as const })),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => h.pathname,
}))
vi.mock('next/image', () => ({
  default: ({ src, alt, ...rest }: { src: string; alt: string; 'data-testid'?: string }) =>
    // eslint-disable-next-line @next/next/no-img-element -- stand-in for next/image in jsdom
    <img src={src} alt={alt} data-testid={rest['data-testid']} />,
}))
vi.mock('@/actions/availability', () => ({
  setAvailability: (...args: unknown[]) => h.setAvailability(...(args as [])),
}))

import { PageInfo } from './page-info'
import { PAGE_INFO } from './page-info-texts'
import { AvailabilityCalendar } from './availability-calendar'
import { DashboardSidenav } from './sidenav'
import { inviteCodeFromInput } from '@/lib/auth/invite-link'

afterEach(() => { cleanup(); h.setAvailability.mockClear() })

// ─── 1. Info banners ──────────────────────────────────────────────────────────

/** tj's texts, verbatim (task FA-M.14 §1) — kept literal here so a drift in PAGE_INFO fails. */
const TEXTS = {
  requests: "New requests from FjordAnglers land here. Open one to see the client's brief, then accept, decline or suggest other dates. You'll also get each request on WhatsApp, so you can reply from there without logging in.",
  requestDetail: "This is the client's brief. Accept, decline or suggest other dates — we pass your answer on to the client. An empty day in your calendar isn't a booking: we always ask you first.",
  clients: "Your confirmed clients. Open one to see their contact details and what you'll receive. Something looks wrong? Message us on WhatsApp.",
  calendar: "Tap a day to block it — we won't send you requests for blocked days. Days that are busy in your connected Google or Apple calendar are blocked automatically. An empty day isn't a booking: we always ask you first.",
  account: "Connect your Google or Apple calendar so we can see when you're busy — we only read busy/free times, never event details, and you can disconnect anytime. Turn on notifications to get new requests instantly. On iPhone, add the app to your home screen first (Share → Add to Home Screen), then open it from the icon.",
} as const

const PAGES: Array<[keyof typeof TEXTS, string]> = [
  ['requests', 'src/app/dashboard/trips/page.tsx'],
  ['requestDetail', 'src/app/dashboard/trips/[id]/page.tsx'],
  ['clients', 'src/app/dashboard/clients/page.tsx'],
  ['calendar', 'src/app/dashboard/calendar/page.tsx'],
  ['account', 'src/app/dashboard/account/page.tsx'],
]

describe('PageInfo — the (i) next to the heading', () => {
  it.each(PAGES)('%s: tap opens the exact text, tap again closes, X closes', (key) => {
    expect(PAGE_INFO[key]).toBe(TEXTS[key])
    const { getByRole, queryByRole, getByText } = render(
      <PageInfo text={PAGE_INFO[key]}><h1>Heading</h1></PageInfo>,
    )
    const toggle = getByRole('button', { name: 'About this page' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(queryByRole('note')).toBeNull()

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(getByRole('note').textContent).toBe(TEXTS[key])
    expect(toggle.getAttribute('aria-controls')).toBe(getByRole('note').id)

    fireEvent.click(toggle)
    expect(queryByRole('note')).toBeNull()

    fireEvent.click(toggle)
    fireEvent.click(within(getByRole('note')).getByRole('button', { name: 'Close' }))
    expect(queryByRole('note')).toBeNull()
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(getByText('Heading').tagName).toBe('H1')
  })

  it.each(PAGES)('%s page wraps its h1 in PageInfo with its own text', (key, file) => {
    const src = readFileSync(file, 'utf8')
    expect(src).toContain(`<PageInfo text={PAGE_INFO.${key}}>`)
    expect(src.indexOf('<PageInfo')).toBeLessThan(src.indexOf('<h1'))
  })
})

// ─── 2. No season blocking ────────────────────────────────────────────────────

describe('AvailabilityCalendar without the season-range banner', () => {
  it('shows no season control; tapping a day still blocks it', async () => {
    const { container, queryByText } = render(<AvailabilityCalendar initialDates={[]} />)
    expect(queryByText(/open\s+season/i)).toBeNull()
    expect(container.querySelectorAll('input[type="date"]').length).toBe(0)
    expect(queryByText(/^Open$/)).toBeNull()

    const day = Array.from(container.querySelectorAll<HTMLButtonElement>('button[data-date]')).find(b => !b.disabled)!
    fireEvent.click(day)
    expect(h.setAvailability).toHaveBeenCalledWith([day.dataset.date], true)
    expect(day.dataset.source).toBe('manual')
  })
})

// ─── 6. Logo in the sidenav ───────────────────────────────────────────────────

describe('DashboardSidenav — logo, not the text wordmark', () => {
  it('desktop sidebar and mobile bar show the logo image linking to /dashboard/trips; drawer too', () => {
    const { container, getAllByTestId, getByRole } = render(<DashboardSidenav guideName="Erik Larsen" avatarUrl={null} />)
    const logos = getAllByTestId('fa-logo')
    expect(logos).toHaveLength(2)
    for (const logo of logos) {
      expect(logo.getAttribute('src')).toBe('/brand/dark-logo.png')
      expect(logo.getAttribute('alt')).toBe('FjordAnglers')
      expect(logo.closest('a')?.getAttribute('href')).toBe('/dashboard/trips')
    }
    expect(container.textContent).not.toContain('FjordAnglers')

    fireEvent.click(getByRole('button', { name: 'Open navigation' }))
    expect(getAllByTestId('fa-logo')).toHaveLength(4)   // drawer header + its copy of the sidebar body
    expect(container.textContent).not.toContain('FjordAnglers')
  })

  it('Clients stands between Assignments and Calendar, on the desktop and in the phone menu (FA-M.23)', () => {
    const { getAllByRole, getByRole } = render(<DashboardSidenav guideName="Erik Larsen" avatarUrl={null} />)
    fireEvent.click(getByRole('button', { name: 'Open navigation' }))
    const menus = getAllByRole('navigation').map(nav => within(nav).getAllByRole('link').map(a => [a.textContent, a.getAttribute('href')]))
    const items = [['Assignments', '/dashboard/trips'], ['Clients', '/dashboard/clients'], ['Calendar', '/dashboard/calendar']]
    expect(menus).toEqual([items, items])
  })

  it('no source file in the panel or the guide link pages keeps the text wordmark', () => {
    const WORDMARK = 'Fjord' + '<span'
    for (const file of [
      'src/components/dashboard/sidenav.tsx',
      'src/app/connect-calendar/done/page.tsx',
      'src/app/connect-calendar/[token]/ConnectPanel.tsx',
      'src/app/r/[token]/page.tsx',
      'src/components/dashboard/no-listing-notice.tsx',
    ]) expect(readFileSync(file, 'utf8')).not.toContain(WORDMARK)
  })
})

// ─── 4. Invite link parsing (the screen itself: src/app/dashboard/no-listing-invite-link.test.tsx) ───────────────────────────────────────

const CODE = 'Ab3_-x'.padEnd(43, 'Z')

describe('inviteCodeFromInput', () => {
  it.each([
    [CODE, CODE],
    [`  ${CODE}\n`, CODE],
    [`https://fjordanglers.com/invite/${CODE}`, CODE],
    [`https://fjordanglers.com/invite/${CODE}/`, CODE],
    [`fjordanglers.com/invite/${CODE}?utm_source=whatsapp`, CODE],
    [`Your link: https://www.fjordanglers.com/invite/${CODE}`, CODE],
  ])('%j → the code', (input, code) => expect(inviteCodeFromInput(input)).toBe(code))

  it.each(['', 'hello', CODE.slice(1), `${CODE}A`, `https://fjordanglers.com/invite/${CODE}A`, `https://fjordanglers.com/r/${CODE}`])(
    '%j → null', input => expect(inviteCodeFromInput(input)).toBeNull(),
  )
})
