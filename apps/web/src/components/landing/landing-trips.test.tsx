// @vitest-environment jsdom
/**
 * FA-7.07 — /iceland/trips's new sections, drawn by the real page view with fixture data:
 *
 *   ‣ "Get my suggestion": the button opens the short form (and `#suggest` opens it too); the four
 *     questions + anglers + name + e-mail (+ optional country), no budget; a missing required field
 *     is refused before anything is sent (RED); a valid form sends no offer, no brief, `page_slug`,
 *     anglers → party_size, days → trip_length (the column's values), the rest in one labelled message.
 *   ‣ CTA band: drawn with a label and a link; with either empty nothing is drawn (RED).
 *   ‣ Journal cards: only the posts the data layer resolved (published) are drawn, in the panel's
 *     order; with none resolved there is no section at all, heading included (RED).
 */
import { describe, it, expect, vi, afterEach, beforeEach, beforeAll } from 'vitest'
import { render, cleanup, screen, fireEvent, act, within } from '@testing-library/react'
import type { LandingPage, LandingRefs, LandingSection } from '@fa/db/shared/landing/page'
import type { BlogPostSummary } from '@fa/db/shared/blog/post'

vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))
vi.mock('@/lib/gtag', () => ({ trackSubmitLeadForm: vi.fn() }))

import LandingPageView from './landing-page-view'
import { trackSubmitLeadForm } from '@/lib/gtag'
import { loadPhoneField } from '@/lib/forms/phone'

// The phone field is fetched on demand; here it is loaded before the forms are drawn (its plain stand-in: phone-field.test.tsx).
beforeAll(() => loadPhoneField())

const PUBLISHED = 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b701'
const DRAFT = 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b702'
const SECOND = 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b703'

const post = (slug: string, title: string): BlogPostSummary => ({
  slug, title, description: `About ${title}.`, imageUrl: '/iceland.jpg', imageAlt: title, category: 'Seasons',
  country: 'Iceland', publishedAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-01T09:00:00.000Z', readMinutes: 4,
})

// What the data layer hands out: published posts only — the draft is absent (landing-queries `withRefs`).
const REFS: LandingRefs = {
  guides: {}, offers: {}, testimonial: null, waters: [],
  // Batch 10: on the hub, every species of the hub's pages (the data layer's union).
  species: ['Brown trout', 'Arctic char', 'Atlantic salmon'],
  posts: { [PUBLISHED]: post('month-by-month', 'When to fish in Iceland'), [SECOND]: post('licences', 'How licences work') },
}

let n = 0
function section(type: string, overrides: Partial<LandingSection>): LandingSection {
  n += 1
  return {
    id: `s${n}`, type, position: n, visible: true, background: 'cream',
    eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [], ...overrides,
  }
}

const suggestion = () => section('suggestion', {
  background: 'grain', eyebrow: 'Not sure which trip?', heading: 'Let a local guide pick the trip for you',
  subtitle: 'Answer four quick questions.',
  items: [{
    button_label: 'Get my suggestion', button_note: '4 questions · about a minute',
    benefits: [
      { icon: 'clock', title: 'A suggestion soon', text: 'One trip that fits.' },
      { icon: 'list', title: 'Guide, water and price', text: null },
      { icon: 'check', title: 'Free, no obligation', text: 'Nothing to pay.' },
    ],
  }],
})

const band = (label: string | null, href: string | null) => section('cta_band', {
  background: 'salmon_band', heading: 'Still not sure which trip fits?', subtitle: 'Tell us and we will suggest one.',
  items: [{ label, href }],
})

const journal = (ids: string[]) => section('blog_cards', {
  eyebrow: 'Read before you go', heading: 'From the journal', items: ids.map(post_id => ({ post_id })),
})

function page(sections: LandingSection[], refs: LandingRefs = REFS): LandingPage {
  return {
    id: 'p1', hubSlug: 'iceland', slug: 'trips', metaTitle: 't', metaDescription: 'd', h1: 'Fly fishing in Iceland with local guides',
    heroDescription: null, heroGallery: [], cta: null, cta2: null,
    visible: false, updatedAt: '2026-12-08T00:00:00Z', sections, refs,
  }
}

const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(() => { n = 0; window.location.hash = '' })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('suggestion — the block and its short form', () => {
  it('draws the heading, button, note and three benefits; the form is closed until the button is pressed', () => {
    render(<LandingPageView page={page([suggestion()])} />)
    expect(screen.getByRole('heading', { name: 'Let a local guide pick the trip for you' })).toBeTruthy()
    expect(screen.getByText('4 questions · about a minute')).toBeTruthy()
    expect(screen.getByTestId('suggestion-benefits').querySelectorAll('li')).toHaveLength(3)
    expect(screen.queryByTestId('suggestion-form')).toBeNull()

    const open = screen.getByTestId('suggestion-open')
    expect(open.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(open)
    expect(open.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByTestId('suggestion-form')).toBeTruthy()
    expect(document.getElementById('suggest')?.getAttribute('data-section-type')).toBe('suggestion')
  })

  it('opens when the page moves to #suggest (the CTA band\'s link)', () => {
    render(<LandingPageView page={page([suggestion(), band('Suggest a trip', '#suggest')])} />)
    expect(screen.queryByTestId('suggestion-form')).toBeNull()
    act(() => {
      window.location.hash = '#suggest'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(screen.getByTestId('suggestion-form')).toBeTruthy()
  })

  const sform = () => screen.getByTestId('suggestion-form')
  const cont = () => fireEvent.click(within(sform()).getByTestId('form-steps-continue'))

  // Measurement before the IS campaign (tj 2026-12-14): the suggestion files an inquiry with the
  // gclid, sends form_open / form_submit (suggestion) and the Ads conversion — the preview none of it.
  async function sendSuggestion(preview: boolean): Promise<{ beacons: Record<string, unknown>[]; body: Record<string, unknown> }> {
    vi.mocked(trackSubmitLeadForm).mockClear()
    window.localStorage.setItem('fa_gclid', JSON.stringify({ value: 'test-trips', expires: Date.now() + 60_000 }))
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }))
    const beacons: Record<string, unknown>[] = []
    Object.defineProperty(navigator, 'sendBeacon', {
      value: (_url: string, data: Blob) => { void data.text().then(t => beacons.push(JSON.parse(t) as Record<string, unknown>)); return true },
      configurable: true,
    })
    try {
      render(<LandingPageView page={page([suggestion()])} preview={preview} />)
      fireEvent.click(screen.getByTestId('suggestion-open'))
      const next = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1))
      const month = next.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
      fireEvent.click(within(within(sform()).getByTestId('month-grid')).getAllByText(month)[0]!)
      fireEvent.click(within(sform()).getByLabelText('2–3 days'))
      fill(/How many anglers/, '2')
      cont(); cont()
      fill(/Your name/, 'Ann Angler')
      fill(/E-mail/, 'ann@example.com')
      fill(/^Phone/, '+44 7400 123456')
      await act(async () => { cont() })
      await screen.findByTestId('suggestion-done')
      await new Promise(r => setTimeout(r, 0))
      return { beacons, body: JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)) as Record<string, unknown> }
    } finally {
      Reflect.deleteProperty(navigator, 'sendBeacon')
      window.localStorage.removeItem('fa_gclid')
    }
  }

  it('RED (was missing): the public page files the inquiry with the gclid, sends form_open and form_submit (suggestion) and the Ads conversion', async () => {
    const { beacons, body } = await sendSuggestion(false)
    expect(body).toMatchObject({ gclid: 'test-trips', page_slug: 'iceland/trips', form_type: 'suggestion' })
    expect(beacons.filter(e => e.event === 'form_open' || e.event === 'form_submit').map(e => [e.event, e.form_type]))
      .toEqual([['form_open', 'suggestion'], ['form_submit', 'suggestion']])
    expect(trackSubmitLeadForm).toHaveBeenCalledTimes(1)
  })

  it('RED (the preview measured): the admin preview files the inquiry, no web_events, no Ads conversion', async () => {
    const { beacons } = await sendSuggestion(true)
    expect(beacons).toEqual([])
    expect(trackSubmitLeadForm).not.toHaveBeenCalled()
  })

  it('asks in three steps (the step map): when, days, anglers · experience, wading, species · name, e-mail, phone, country — no budget', () => {
    render(<LandingPageView page={page([suggestion()])} />)
    fireEvent.click(screen.getByTestId('suggestion-open'))
    const labels = (step: number) => [...sform().querySelectorAll(`[data-form-step="${step}"] label[for], [data-form-step="${step}"] legend`)]
      .map(l => l.textContent?.replace(' *', '').replace(' (optional)', ''))
    expect(labels(1)).toEqual(['When are you coming?', 'How many days of fishing?', 'How many anglers?'])
    // The dates are the site's calendar: a range or a flexible month — no text field.
    expect(sform().querySelector('[data-field="when"] input[type="text"]')).toBeNull()
    expect([...sform().querySelectorAll<HTMLInputElement>('input[name="suggest-dates-mode"]')].map(r => r.value)).toEqual(['exact', 'flexible'])
    expect(labels(2)).toEqual(['Your experience', 'How do you feel about wading and walking?', 'What would you like to catch?'])
    // The species are the hub's, in order, then "No preference"; no text field for the fish any more.
    expect([...sform().querySelectorAll('[data-testid="suggest-species-pick"] label')].map(l => l.textContent))
      .toEqual(['Brown trout', 'Arctic char', 'Atlantic salmon', 'No preference — whatever’s best that week'])
    expect(sform().querySelector('input[name="fish"]')).toBeNull()
    expect(labels(3)).toEqual(['Your name', 'E-mail', 'Phone', 'Travelling from'])
    expect(sform().textContent).not.toMatch(/budget/i)
    expect([...sform().querySelectorAll<HTMLInputElement>('input[name="suggest-days"]')].map(o => o.value)).toEqual(['1', '2-3', '4-7', '7+'])
  })

  it('RED: a missing required field of step 1 (when, days, anglers) is refused, step 1 stays, nothing is sent', () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    render(<LandingPageView page={page([suggestion()])} />)
    fireEvent.click(screen.getByTestId('suggestion-open'))
    cont()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(sform().getAttribute('data-step')).toBe('1')
    expect(screen.getByText('Pick your dates, or a month.')).toBeTruthy()
    expect(screen.getByText('How many days of fishing.')).toBeTruthy()
    expect(screen.getByText('How many anglers (1–20).')).toBeTruthy()
    // Not the contact step's: "Continue" checks only the step it is on.
    expect(screen.queryByText('Your name.')).toBeNull()
  })

  /** Opens the form and answers step 1; step 2 has nothing required. */
  function toContact() {
    render(<LandingPageView page={page([suggestion()])} />)
    fireEvent.click(screen.getByTestId('suggestion-open'))
    const month = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1)).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
    fireEvent.click(within(within(sform()).getByTestId('month-grid')).getAllByText(month)[0]!)
    fireEvent.click(within(sform()).getByLabelText('2–3 days'))
    fill(/How many anglers/, '2')
    cont(); cont()
  }

  it('the phone is optional (tj 2026-12-23): labelled so, nothing under it, and left empty the inquiry goes out with no number', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }))
    toContact()
    fill(/Your name/, 'Ann Angler')
    fill(/E-mail/, 'ann@example.com')
    const phone = within(sform()).getByLabelText('Phone (optional)')
    expect(phone.getAttribute('aria-describedby')).toBeNull()
    expect(sform().querySelector('[data-field="phone"]')?.textContent).not.toMatch(/SMS|\*/)
    cont()
    await screen.findByTestId('suggestion-done')
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toHaveProperty('angler_phone', null)
  })

  it('a wrong number stops the form; the field cleared loses the error and lets the inquiry through', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }))
    toContact()
    fill(/Your name/, 'Ann Angler')
    fill(/E-mail/, 'ann@example.com')
    fill(/^Phone/, '94187')
    cont()
    const error = within(sform()).getByText('Check the number: it looks too short or has a digit wrong.')
    expect(document.getElementById(within(sform()).getByLabelText(/^Phone/).getAttribute('aria-describedby') ?? '')).toBe(error)
    expect(fetchMock).not.toHaveBeenCalled()
    fill(/^Phone/, '')
    expect(within(sform()).queryByRole('alert')).toBeNull()
    cont()
    await screen.findByTestId('suggestion-done')
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toHaveProperty('angler_phone', null)
  })

  it('an edited field loses its error at once, before the next "Continue"; the others keep theirs', () => {
    render(<LandingPageView page={page([suggestion()])} />)
    fireEvent.click(screen.getByTestId('suggestion-open'))
    const gone = (message: string, left: number) => {
      expect(within(sform()).queryByText(message)).toBeNull()
      expect(within(sform()).queryAllByRole('alert')).toHaveLength(left)
    }
    cont()
    expect(within(sform()).getAllByRole('alert')).toHaveLength(3)
    const month = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1)).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
    fireEvent.click(within(within(sform()).getByTestId('month-grid')).getAllByText(month)[0]!); gone('Pick your dates, or a month.', 2)
    fireEvent.click(within(sform()).getByLabelText('2–3 days')); gone('How many days of fishing.', 1)
    fill(/How many anglers/, '2'); gone('How many anglers (1–20).', 0)
    cont(); cont()
    fill(/^Phone/, '94187')
    cont()
    expect(within(sform()).getAllByRole('alert')).toHaveLength(3)
    fill(/Your name/, 'A'); gone('Your name.', 2)
    fill(/E-mail/, 'a'); gone('An address we can reply to.', 1)
    fill(/^Phone/, '941875'); gone('Check the number: it looks too short or has a digit wrong.', 0)
  })

  // The wizard's rule and message: optional (tj 2026-12-23), but a typed number has to be right.
  it.each([
    ['a number too short for its country', '+44 77', 'Check the number: it looks too short or has a digit wrong.'],
    ['a US number too short', '94187', 'Check the number: it looks too short or has a digit wrong.'],
  ])('RED: %s on the contact step → nothing sent, the error shown, focus on the phone field', (_, phone, message) => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    render(<LandingPageView page={page([suggestion()])} />)
    fireEvent.click(screen.getByTestId('suggestion-open'))
    const next = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1))
    const month = next.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
    fireEvent.click(within(within(sform()).getByTestId('month-grid')).getAllByText(month)[0]!)
    fireEvent.click(within(sform()).getByLabelText('2–3 days'))
    fill(/How many anglers/, '2')
    cont()
    cont()
    fill(/Your name/, 'Ann Angler')
    fill(/E-mail/, 'ann@example.com')
    fill(/^Phone/, phone)
    fireEvent.change(within(sform()).getByLabelText(/Travelling from/), { target: { value: 'GB' } })
    cont()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(sform().getAttribute('data-step')).toBe('3')
    expect(within(sform()).getByText(message)).toBeTruthy()
    expect(document.activeElement).toBe(within(sform()).getByLabelText(/^Phone/))
  })

  describe('the newsletter checkbox on the contact step (FA-7.21)', () => {
    const THANKS = 'One more thing: if you are not on our list yet, open the email we sent you to confirm the newsletter.'
    const box = () => within(sform()).getByRole('checkbox', { name: /^Send me FjordAnglers news by email/ }) as HTMLInputElement

    it('is last on the step, unticked and not required; the whole row toggles it, the policy link does not', () => {
      toContact()
      expect(box().checked).toBe(false)
      expect(box().required).toBe(false)
      const row = box().closest('label')!
      const fields = [...sform().querySelectorAll('[data-form-step="3"] input, [data-form-step="3"] select')]
      expect(fields[fields.length - 1]).toBe(box())
      expect(row.textContent).toBe('Send me FjordAnglers news by email: new trips, open dates and reports from the water. Unsubscribe anytime. Privacy policy')
      // Only the offer's form says who gets the details.
      expect(sform().textContent).not.toContain('We share your details')

      fireEvent.click(within(row).getByText(/new trips, open dates/))
      expect(box().checked).toBe(true)
      fireEvent.click(within(row).getByRole('link', { name: 'Privacy policy' }))
      expect(box().checked).toBe(true)
      box().focus()
      expect(document.activeElement).toBe(box())
      expect(box().tabIndex).toBe(0)
    })

    it.each([[true, 1], [false, 0]])('ticked %s: sent as such, and the thank-you asks to confirm only then', async (ticked, lines) => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }))
      toContact()
      fill(/Your name/, 'Ann Angler')
      fill(/E-mail/, 'ann@example.com')
      fill(/^Phone/, '+44 7400 123456')
      if (ticked) fireEvent.click(box())
      cont()
      const done = await screen.findByTestId('suggestion-done')
      expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toHaveProperty('newsletter', ticked)
      expect(within(done).queryAllByText(THANKS)).toHaveLength(lines)
    })
  })

  it('sends the same request as before the steps: no offer and no brief, page_slug, party_size, trip_length, country, one labelled message', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 'i1', status: 'new' }), { status: 201 }))
    render(<LandingPageView page={page([suggestion()])} />)
    fireEvent.click(screen.getByTestId('suggestion-open'))
    const next = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1))
    const month = next.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
    fireEvent.click(within(within(sform()).getByTestId('month-grid')).getAllByText(month)[0]!)
    fireEvent.click(within(sform()).getByLabelText('2–3 days'))
    fill(/How many anglers/, '2')
    cont()
    fireEvent.click(within(sform()).getByLabelText('Brown trout'))
    fireEvent.click(within(sform()).getByLabelText('Some wading and short walks are fine'))
    fireEvent.change(within(sform()).getByLabelText(/Your experience/), { target: { value: 'New to fly fishing' } })
    cont()
    fill(/Your name/, 'Ann Angler')
    fill(/E-mail/, 'ann@example.com')
    fill(/^Phone/, '+44 7400 123456')
    fireEvent.change(within(sform()).getByLabelText(/Travelling from/), { target: { value: 'GB' } })
    expect(within(sform()).getByTestId('form-steps-continue').textContent).toBe('Get my suggestion')
    await act(async () => { cont() })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/inquiries')
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)) as Record<string, unknown>
    expect(body).toMatchObject({
      experience_page_id: null, page_slug: 'iceland/trips', party_size: 2, trip_length: '2-3', angler_country: 'GB',
      angler_name: 'Ann Angler', angler_email: 'ann@example.com', requested_dates: [],
      angler_phone: '+447400123456', angler_phone_country: 'GB', newsletter: false,
      message: `Get my suggestion\nWhen: Flexible — ${month} ${next.getUTCFullYear()}\nExperience: New to fly fishing\nWading: some wading fine\nSpecies: Brown trout`,
    })
    expect(body).not.toHaveProperty('brief')
    expect(body).not.toHaveProperty('trip_id')
    expect(screen.getByTestId('suggestion-done')).toBeTruthy()
  })
})

describe('cta_band', () => {
  it('draws the line, the text and the button with its link', () => {
    render(<LandingPageView page={page([band('Suggest a trip', '#suggest')])} />)
    const link = screen.getByRole('link', { name: 'Suggest a trip' })
    expect(link.getAttribute('href')).toBe('#suggest')
    expect(screen.getByText('Still not sure which trip fits?')).toBeTruthy()
  })

  it.each([
    ['no label', null, '#suggest'],
    ['no link', 'Suggest a trip', null],
  ])('RED: %s → nothing drawn, not even the line', (_, label, href) => {
    render(<LandingPageView page={page([band(label, href)])} />)
    expect(screen.queryByTestId('cta-band')).toBeNull()
    expect(screen.queryByText('Still not sure which trip fits?')).toBeNull()
    expect(document.querySelector('[data-section-type="cta_band"]')).toBeNull()
  })
})

describe('blog_cards — "From the journal"', () => {
  it('draws only the resolved (published) posts, in the panel\'s order; the draft\'s card is not drawn', () => {
    render(<LandingPageView page={page([journal([DRAFT, SECOND, PUBLISHED])])} />)
    const titles = [...screen.getByTestId('blog-cards').querySelectorAll('h3')].map(h => h.textContent)
    expect(titles).toEqual(['How licences work', 'When to fish in Iceland'])
    expect(screen.getByRole('link', { name: 'When to fish in Iceland' }).getAttribute('href')).toBe('/blog/month-by-month')
    expect(screen.getAllByText('December 1, 2026 · 4 min read')).toHaveLength(2)
  })

  it('RED: no post resolves → no section at all, heading included', () => {
    render(<LandingPageView page={page([journal([DRAFT])])} />)
    expect(screen.queryByTestId('blog-cards')).toBeNull()
    expect(screen.queryByText('From the journal')).toBeNull()
    expect(document.querySelector('[data-section-type="blog_cards"]')).toBeNull()
  })

  it('RED: a page whose refs carry no posts at all (no blog_cards read) draws nothing', () => {
    const withoutPosts: LandingRefs = { guides: {}, offers: {}, testimonial: null, waters: [] }
    render(<LandingPageView page={page([journal([PUBLISHED])], withoutPosts)} />)
    expect(document.querySelector('[data-section-type="blog_cards"]')).toBeNull()
  })
})
