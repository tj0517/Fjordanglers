// @vitest-environment jsdom
/**
 * FA-M.14 §4 — a guide account with no listing sees "Paste your invite link": a full invite URL or the
 * bare code opens /invite/<code> with a full page load (the code must not reach a script on /dashboard).
 * Rendered through the real dashboard layout with Supabase replaced by the account's rows.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup, fireEvent } from '@testing-library/react'

const h = vi.hoisted(() => ({
  navigate: vi.fn(),
  user: { id: 'u-1' } as { id: string } | null,
  role: 'guide' as string,
  guide: null as Record<string, unknown> | null,
}))
// Stand-in for window.location.assign (jsdom cannot navigate): the page load the form asks for.
const assign = vi.fn((url: string) => h.navigate(url))
Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, assign } })

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  redirect: (to: string) => { throw new Error(`redirect ${to}`) },
}))
vi.mock('next/image', () => ({
  default: ({ src, alt, ...rest }: { src: string; alt: string; 'data-testid'?: string }) =>
    // eslint-disable-next-line @next/next/no-img-element -- stand-in for next/image in jsdom
    <img src={src} alt={alt} data-testid={rest['data-testid']} />,
}))
vi.mock('@/actions/auth', () => ({ signOut: vi.fn() }))
vi.mock('@/components/dashboard/terms-gate', () => ({ TermsGate: () => null }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: h.user } }) },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: table === 'profiles' ? { role: h.role } : null }),
          maybeSingle: async () => ({ data: table === 'guides' ? h.guide : null }),
        }),
      }),
    }),
  }),
}))

import DashboardLayout from '@/app/dashboard/layout'

const CODE = 'Ab3_-x'.padEnd(43, 'Z')

afterEach(() => { cleanup(); h.navigate.mockClear() })

async function noListingScreen() {
  h.user = { id: 'u-1' }; h.role = 'guide'; h.guide = null
  return render(await DashboardLayout({ children: <p>panel</p> }))
}

describe('Dashboard layout — guide account with no listing', () => {
  it('pasting a full invite URL opens /invite/<code> (full page load)', async () => {
    const { getByLabelText, getByRole, queryByText } = await noListingScreen()
    expect(queryByText('panel')).toBeNull()
    fireEvent.change(getByLabelText('Paste your invite link'), { target: { value: `https://fjordanglers.com/invite/${CODE}` } })
    fireEvent.click(getByRole('button', { name: 'Link my account' }))
    expect(h.navigate).toHaveBeenCalledWith(`/invite/${CODE}`)
  })

  it('pasting the bare code opens /invite/<code>', async () => {
    const { getByLabelText, getByRole } = await noListingScreen()
    fireEvent.change(getByLabelText('Paste your invite link'), { target: { value: CODE } })
    fireEvent.click(getByRole('button', { name: 'Link my account' }))
    expect(h.navigate).toHaveBeenCalledWith(`/invite/${CODE}`)
  })

  it('anything else stays on the page with a hint; Log out and the logo are still there', async () => {
    const { getByLabelText, getByRole, getByTestId } = await noListingScreen()
    fireEvent.change(getByLabelText('Paste your invite link'), { target: { value: 'not a link' } })
    fireEvent.click(getByRole('button', { name: 'Link my account' }))
    expect(h.navigate).not.toHaveBeenCalled()
    expect(getByRole('alert').textContent).toContain("doesn't look like an invite link")
    expect(getByRole('button', { name: 'Log out' })).toBeTruthy()
    expect(getByTestId('fa-logo').getAttribute('alt')).toBe('FjordAnglers')
  })
})
