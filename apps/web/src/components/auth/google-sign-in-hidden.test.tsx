// @vitest-environment jsdom
/**
 * FA-M.14 §5 — "Sign in / Sign up with Google" is hidden (tj 2026-11-27: Google sign-in not working).
 * Connecting a Google *calendar* from the account is a different flow and still renders.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup, fireEvent } from '@testing-library/react'

const h = vi.hoisted(() => ({ params: new URLSearchParams() }))

vi.mock('next/navigation', () => ({
  useSearchParams: () => h.params,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
vi.mock('@/actions/auth', () => ({ signIn: vi.fn(), signUp: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { signInWithOAuth: vi.fn() } }) }))
vi.mock('@/actions/calendar', () => ({
  disconnectCalendar: vi.fn(), startAppleCalendarConnect: vi.fn(), startGoogleCalendarConnect: vi.fn(),
}))

import { AuthTabs } from './auth-tabs'
import { CalendarConnectCard } from '@/app/dashboard/account/CalendarConnectCard'

afterEach(() => { cleanup(); h.params = new URLSearchParams() })

describe('/login — no Google sign-in', () => {
  it('Log In tab: email + password only, no Google button', () => {
    const { container, queryByText, getByRole } = render(<AuthTabs />)
    expect(getByRole('button', { name: 'Sign in' })).toBeTruthy()
    expect(container.textContent).not.toMatch(/google/i)
    expect(queryByText(/^or$/)).toBeNull()
  })

  it('Sign Up tab (also via ?tab=register): no Google button', () => {
    const { container, getByRole } = render(<AuthTabs />)
    fireEvent.click(getByRole('button', { name: 'Sign Up' }))
    expect(getByRole('button', { name: 'Create account' })).toBeTruthy()
    expect(container.textContent).not.toMatch(/google/i)
    cleanup()

    h.params = new URLSearchParams('tab=register')
    const second = render(<AuthTabs />)
    expect(second.getByRole('button', { name: 'Create account' })).toBeTruthy()
    expect(second.container.textContent).not.toMatch(/google/i)
  })
})

describe('Account — Google *calendar* connect still there', () => {
  it('renders "Connect Google Calendar", enabled', () => {
    const { getByRole } = render(
      <CalendarConnectCard guideId="g-1" connection={null} googleAvailable appleAvailable />,
    )
    const button = getByRole('button', { name: /Connect Google Calendar/ }) as HTMLButtonElement
    expect(button.disabled).toBe(false)
  })
})
