// @vitest-environment jsdom
/**
 * FA-M.14 §3 — no dead end after connecting a calendar from the signed link (no session): the Google
 * return page and the Apple success state both offer "Open FjordAnglers app" → /login?next=/dashboard/calendar
 * and say the page can be closed. The status texts stay. Both show the logo.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup, fireEvent, waitFor } from '@testing-library/react'

vi.mock('next/image', () => ({
  default: ({ src, alt, ...rest }: { src: string; alt: string; 'data-testid'?: string }) =>
    // eslint-disable-next-line @next/next/no-img-element -- stand-in for next/image in jsdom
    <img src={src} alt={alt} data-testid={rest['data-testid']} />,
}))
const connectCalendar = vi.fn()
vi.mock('@/app/connect-calendar/[token]/actions', () => ({
  connectCalendar: (...a: unknown[]) => connectCalendar(...a),
  startGoogleFromLink: vi.fn(),
}))

import ConnectCalendarDonePage from './done/page'
import { ConnectPanel } from './[token]/ConnectPanel'

const OPEN_APP = '/login?next=/dashboard/calendar'

afterEach(() => { cleanup(); connectCalendar.mockReset() })

async function donePage(status: string) {
  return render(await ConnectCalendarDonePage({ searchParams: Promise.resolve({ status }) }))
}

describe('/connect-calendar/done (Google from the signed link)', () => {
  it('connected: "Open FjordAnglers app" → login to the calendar, "You can also close this page.", status text kept, logo', async () => {
    const { getByRole, getByText, getByTestId } = await donePage('connected')
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Google Calendar connected')
    expect(getByText('We now see when you’re busy — never what’s in your calendar.')).toBeTruthy()
    expect(getByRole('link', { name: 'Open FjordAnglers app' }).getAttribute('href')).toBe(OPEN_APP)
    expect(getByText('You can also close this page.')).toBeTruthy()
    expect(getByTestId('fa-logo').getAttribute('src')).toBe('/brand/dark-logo.png')
  })

  it.each(['denied', 'error'])('%s: the same way out; the WhatsApp link stays', async status => {
    const { getByRole, getByText } = await donePage(status)
    expect(getByRole('link', { name: 'Open FjordAnglers app' }).getAttribute('href')).toBe(OPEN_APP)
    expect(getByText('You can also close this page.')).toBeTruthy()
    expect(getByRole('link', { name: 'Write to us on WhatsApp' })).toBeTruthy()
  })
})

describe('ConnectPanel success state (Apple from the signed link)', () => {
  it('after a connect: "Open FjordAnglers app" → login to the calendar and "You can also close this page."', async () => {
    connectCalendar.mockResolvedValue({ kind: 'connected', busyDays: 3 })
    const { getByLabelText, getByRole, getByText, findByTestId, getAllByTestId } =
      render(<ConnectPanel token={'t'.repeat(43)} available googleAvailable={false} />)
    expect(getAllByTestId('fa-logo')).toHaveLength(1)

    fireEvent.change(getByLabelText('Calendar link'), { target: { value: 'webcal://p01-caldav.icloud.com/x' } })
    fireEvent.click(getByRole('button', { name: 'Connect' }))
    await findByTestId('connect-calendar-done')
    await waitFor(() => expect(connectCalendar).toHaveBeenCalled())

    expect(getByRole('heading', { level: 1 }).textContent).toBe('Calendar connected')
    expect(getByText('3 busy days in the next 12 months.')).toBeTruthy()
    expect(getByRole('link', { name: 'Open FjordAnglers app' }).getAttribute('href')).toBe(OPEN_APP)
    expect(getByText('You can also close this page.')).toBeTruthy()
    expect(getAllByTestId('fa-logo')).toHaveLength(1)
  })
})
