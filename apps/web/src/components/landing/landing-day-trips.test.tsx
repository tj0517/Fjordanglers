// @vitest-environment jsdom
/**
 * FA-7.04 — the section types of /iceland/day-trips, drawn the way a visitor gets them.
 *
 *   - The inquiry form files the inquiry under an option the visitor picks (O-56 c, D1): nothing is
 *     picked to begin with, and the v2 form does not move on until something is — red: Continue
 *     without a choice sends nothing and says why. Picked, it sends the option's label
 *     (`selected_option`), its offer's id when it has one, and the page's `page_slug`
 *     ('iceland/day-trips') through the one inquiry endpoint.
 *   - A trip card's "Check dates" picks the option with its offer in the form.
 *   - Design pass 2 (tj 2026-12-09): an option's offer is optional. An option with none (not set, or
 *     no longer active: the data layer leaves it out of refs) is still offered and files the inquiry
 *     with no offer; the form draws whenever the section is on — red: the old rule hid it and drew
 *     "No offers set" in the preview.
 *   - Empty means absent: no testimonial → no "What anglers said"; a guide that does not resolve
 *     is not drawn; an empty price is not drawn.
 *   - First names only, and no guide profile links (a profile address carries the surname).
 *
 * The server side of the choice — an offer id that is missing or not active is refused with 404 and
 * no inquiry — is proven against the local database (.fa-proofs/FA-7.04/form-walk.txt): the API's
 * mocked unit tests cannot prove a status filter.
 */
import { describe, it, expect, vi, afterEach, beforeEach, beforeAll } from 'vitest'
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react'
import grainCss from '@/components/site/grain.module.css'
import type { LandingPage, LandingRefs, LandingSection } from '@fa/db/shared/landing/page'

vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))
vi.mock('@/lib/gtag', async importOriginal => ({ ...(await importOriginal<typeof import('@/lib/gtag')>()), trackSubmitLeadForm: vi.fn() }))

import LandingPageView from './landing-page-view'
import { trackSubmitLeadForm } from '@/lib/gtag'
import { loadPhoneField } from '@/lib/forms/phone'

// The phone field is fetched on demand; here it is loaded before the forms are drawn (its plain stand-in: phone-field.test.tsx).
beforeAll(() => loadPhoneField())

const CLASSIC = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202'
const BIG_FISH = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e101'
const GONE = 'e3e3e3e3-e3e3-4e3e-8e3e-e3e3e3e3e303'
const JON = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'

function offer(id: string, guideFirstName: string) {
  return {
    id, guideFirstName, country: 'Iceland', offerMode: 'custom' as const, currency: 'EUR',
    priceFromCents: null, priceToCents: null, minDays: 1, maxDays: 1, maxAnglersPerGuide: 3, responseSlaHours: 24,
  }
}

/** A water of the page's map (FA-7.05): no geometry here — the map fetches it. */
function water(id: string, name: string, guideIds: string[]) {
  return { id, name, kind: 'river' as const, marker: [-21, 64] as [number, number], description: null, photos: [], guideIds }
}

const REFS: LandingRefs = {
  guides: { [JON]: { id: JON, firstName: 'Jon', base: 'Reykjavik', photo: null } },
  offers: { [CLASSIC]: offer(CLASSIC, 'Jon'), [BIG_FISH]: offer(BIG_FISH, 'Hana') },
  testimonial: null,
  waters: [],
}

let n = 0
function section(type: string, overrides: Partial<LandingSection>): LandingSection {
  n += 1
  return {
    id: `s${n}`, type, position: n, visible: true, background: 'cream',
    eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [], ...overrides,
  }
}

const tripCards = () => section('trip_cards', {
  heading: 'What kind of day?',
  items: [
    { title: 'Classic', price_from_cents: 100000, currency: 'USD', price_unit: '/ 2 anglers', offer_id: CLASSIC, cta_label: 'Check dates', tags: [] },
    { title: 'Big fish', price_from_cents: null, currency: 'USD', price_unit: '/ 2 anglers', offer_id: null, cta_label: 'Check dates', tags: [] },
  ],
})
const form = (items: unknown[]) => section('inquiry_form', {
  background: 'grain', eyebrow: 'Next step', heading: 'Send your inquiry', items,
})

function page(sections: LandingSection[], refs: LandingRefs = REFS): LandingPage {
  return {
    id: 'p', hubSlug: 'iceland', slug: 'day-trips', metaTitle: 'T', metaDescription: 'D',
    h1: 'Guided Fishing Day Trips from Reykjavík', heroDescription: null, heroGallery: [],
    cta: { label: 'Check availability', href: '#zapytanie' }, visible: true, updatedAt: '2026-12-06T00:00:00Z',
    sections, refs,
  }
}

let fetchMock: ReturnType<typeof vi.fn>
let errorSpy: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  window.sessionStorage.clear()
  Element.prototype.scrollIntoView = vi.fn()
  fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'inq-1', status: 'new' }) })
  vi.stubGlobal('fetch', fetchMock)
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); errorSpy.mockRestore() })

function completeStepOne() {
  const now = new Date()
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  const month = next.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
  const year = String(next.getUTCFullYear())
  const tile = [...screen.getAllByText(month)].find(el => el.parentElement?.textContent === `${month}${year}`)
  if (tile == null) throw new Error(`no month tile for ${month} ${year}`)
  fireEvent.click(tile)
}

/** The offer choice's radios only — the v2 form has radios of its own. */
function offerRadios(): HTMLInputElement[] {
  return within(screen.getByRole('radiogroup', { name: 'Pick your trip' })).getAllByRole('radio') as HTMLInputElement[]
}

/** The card's "Continue" / "Send inquiry" (design pass 2, batch 8: the form runs its steps in the card). */
function cardNext() {
  fireEvent.click(within(screen.getByTestId('inquiry-card')).getByTestId('form-steps-continue'))
}

async function sendRestOfForm() {
  cardNext()
  for (const text of ['Some experience', 'Some wading and short walks are fine']) fireEvent.click(screen.getByText(text))
  cardNext()
  fireEvent.change(screen.getByLabelText(/First name/), { target: { value: 'Anna' } })
  fireEvent.change(screen.getByLabelText(/Last name/), { target: { value: 'Angler' } })
  fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: 'anna@angler.test' } })
  fireEvent.change(screen.getByLabelText(/Travelling from/), { target: { value: 'PL' } })
  fireEvent.change(screen.getByLabelText(/^Phone/), { target: { value: '+48 600 100 200' } })
  cardNext()
  await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  return JSON.parse(fetchMock.mock.calls[0][1].body as string) as Record<string, unknown>
}

describe('the inquiry form pins the inquiry to the offer the visitor picks', () => {
  const choices = [{ label: 'Classic', offer_id: CLASSIC }, { label: 'Big fish', offer_id: BIG_FISH }]

  it('offers the resolved offers by label and guide first name, none picked', () => {
    render(<LandingPageView page={page([form(choices)])} />)
    const radios = offerRadios()
    expect(radios.map(r => r.value)).toEqual(['option-0', 'option-1'])
    expect(radios.every(r => !r.checked)).toBe(true)
    expect(screen.getByText('Jon’s offer')).toBeTruthy()
    expect(screen.getByText('Free inquiry · Deposit once confirmed by your guide')).toBeTruthy()
    // Nothing picked, so the form's summary names no trip yet.
    expect(within(screen.getByTestId('inquiry-summary')).getByText('Pick your trip')).toBeTruthy()
    fireEvent.click(offerRadios()[1]!)
    expect(within(screen.getByTestId('inquiry-summary')).getByText('Big fish')).toBeTruthy()
  })

  it('red: Continue with no offer picked moves nothing, sends nothing and says why', () => {
    render(<LandingPageView page={page([form(choices)])} />)
    completeStepOne()
    cardNext()
    expect(screen.getByRole('alert').textContent).toBe('Pick the trip your inquiry is for.')
    // The card stays on step 1 and the full-screen form does not open.
    expect(screen.getByTestId('inquiry-card').getAttribute('data-step')).toBe('1')
    expect(screen.queryByTestId('wizard-next')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('picked: sends the picked offer and page_slug iceland/day-trips to the one endpoint', async () => {
    render(<LandingPageView page={page([form(choices)])} />)
    fireEvent.click(offerRadios()[1]!)
    completeStepOne()
    const body = await sendRestOfForm()
    expect(fetchMock.mock.calls[0][0]).toBe('/api/inquiries')
    expect(body.experience_page_id).toBe(BIG_FISH)
    expect(body.selected_option).toBe('Big fish')
    expect(body.page_slug).toBe('iceland/day-trips')
    expect(body).not.toHaveProperty('page_version')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('in steps, in the card (design pass 2, batch 8): the choice and the trip, then Details — no pop-up — and Back keeps every answer', () => {
    render(<LandingPageView page={page([form(choices)])} />)
    const card = () => screen.getByTestId('inquiry-card')
    // Step 1: the trip choice is its first question, then the dates and who is coming.
    expect(within(card().querySelector('[data-form-step="1"]') as HTMLElement).getByRole('radiogroup', { name: 'Pick your trip' })).toBeTruthy()
    expect(card().querySelector('[data-form-step="1"] [data-field="flexMonth"]')).toBeTruthy()
    expect(card().querySelector('[data-form-step="2"] [data-field="skillLevel"]')).toBeTruthy()
    expect(card().querySelector('[data-form-step="3"] [data-field="email"]')).toBeTruthy()

    fireEvent.click(offerRadios()[1]!)
    completeStepOne()
    cardNext()
    expect(card().getAttribute('data-step')).toBe('2')
    expect(screen.queryByTestId('inquiry-wizard')).toBeNull()
    // Details: Continue checks only this step's questions.
    cardNext()
    expect(card().getAttribute('data-step')).toBe('2')
    expect(screen.getByText('Pick the one that fits you best.')).toBeTruthy()
    expect(screen.queryByText('Your first name.')).toBeNull()

    fireEvent.click(screen.getByText('Some experience'))
    fireEvent.click(within(card()).getByTestId('form-steps-back'))
    expect(card().getAttribute('data-step')).toBe('1')
    expect(offerRadios()[1]!.checked).toBe(true)
    cardNext()
    expect((screen.getByText('Some experience').closest('label')!.querySelector('input') as HTMLInputElement).checked).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('an error puts the focus on what is missing: the first month tile, then the first empty contact field (tj 2026-12-13)', async () => {
    render(<LandingPageView page={page([form(choices)])} />)
    const card = () => screen.getByTestId('inquiry-card')
    const focused = () => document.activeElement as HTMLElement

    fireEvent.click(offerRadios()[1]!)
    cardNext() // no month
    await waitFor(() => expect(focused().getAttribute('name')).toBe('flex-month'))
    expect(focused()).toBe(card().querySelector('[data-testid="month-grid"] input'))

    completeStepOne()
    cardNext()
    fireEvent.click(screen.getByText('Some experience'))
    cardNext()
    cardNext() // step 3, all empty
    await waitFor(() => expect(focused()).toBe(screen.getByLabelText(/First name/)))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('the month box fits the twelve months — no empty band under them; the calendar keeps its 300 px (tj 2026-12-13)', () => {
    render(<LandingPageView page={page([form(choices)])} />)
    const box = () => within(screen.getByTestId('inquiry-card')).getByTestId('dates-box')
    expect(box().style.minHeight).toBe('')
    fireEvent.click(within(screen.getByTestId('inquiry-card')).getByText('I have exact dates'))
    expect(box().style.minHeight).toBe('300px')
  })

  it('the note under the button says "nothing is sent before the last step" — except on the last step (tj 2026-12-13)', () => {
    render(<LandingPageView page={page([form(choices)])} />)
    const card = () => screen.getByTestId('inquiry-card')
    expect(card().textContent).toContain('nothing is sent before the last step')
    fireEvent.click(offerRadios()[1]!)
    completeStepOne()
    cardNext()
    fireEvent.click(screen.getByText('Some experience'))
    cardNext()
    expect(card().getAttribute('data-step')).toBe('3')
    expect(card().textContent).not.toContain('nothing is sent')
    expect(card().textContent).toContain('Free and non-binding')
  })

  it('a trip card’s "Check dates" picks its offer in the form', () => {
    render(<LandingPageView page={page([tripCards(), form(choices)])} />)
    const button = screen.getByRole('link', { name: 'Check dates' })
    expect(button.getAttribute('href')).toBe('#zapytanie')
    fireEvent.click(button)
    expect(offerRadios().find(r => r.checked)?.value).toBe('option-0')
  })

  it('a card with no offer and no link has no button and no price', () => {
    const { container } = render(<LandingPageView page={page([tripCards(), form(choices)])} />)
    const big = screen.getByText('Big fish', { selector: 'h3' }).closest('article')!
    expect(within(big).queryByRole('link')).toBeNull()
    expect(within(big).getByTestId('hub-card-price').textContent).toBe('')
    expect(container.textContent).toContain('From $1,000 / 2 anglers')
  })
})

describe('options without an offer (design pass 2, tj 2026-12-09)', () => {
  // Not set (prod starts this way), or set to an offer that is not active (refs leave it out).
  const unresolved = [{ label: 'Classic', offer_id: null }, { label: 'Big fish', offer_id: GONE }]

  it('red: the public page draws the form with every option — the old rule drew no form at all', () => {
    const { container } = render(<LandingPageView page={page([form(unresolved)])} />)
    expect(container.querySelector('#zapytanie')).not.toBeNull()
    expect(container.textContent).toContain('Send your inquiry')
    expect(offerRadios().map(r => r.closest('label')?.textContent)).toEqual(['Classic', 'Big fish'])
  })

  it('the admin preview draws the same form, no "No offers set" warning', () => {
    const { container } = render(<LandingPageView page={page([form(unresolved)])} preview />)
    expect(container.textContent).not.toContain('No offers set')
    expect(offerRadios()).toHaveLength(2)
  })

  it('picked: no experience_page_id; the option, page_slug and the stored UTM go to the one endpoint', async () => {
    window.localStorage.setItem('fa_utm', JSON.stringify({ value: { utm_source: 'google', utm_campaign: 'iceland' }, expires: Date.now() + 60_000 }))
    render(<LandingPageView page={page([form(unresolved)])} />)
    fireEvent.click(offerRadios()[1]!)
    completeStepOne()
    const body = await sendRestOfForm()
    window.localStorage.removeItem('fa_utm')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/inquiries')
    expect(body.experience_page_id).toBeNull()
    expect(body.selected_option).toBe('Big fish')
    expect(body.page_slug).toBe('iceland/day-trips')
    expect(body.utm).toEqual({ utm_source: 'google', utm_campaign: 'iceland' })
  })

  it('a mix: the option with an active offer is pinned to it, the other is not', async () => {
    render(<LandingPageView page={page([form([{ label: 'Classic', offer_id: CLASSIC }, { label: 'Big fish', offer_id: null }])])} />)
    expect(screen.getByText('Jon’s offer')).toBeTruthy()
    fireEvent.click(offerRadios()[0]!)
    completeStepOne()
    const body = await sendRestOfForm()
    expect(body.experience_page_id).toBe(CLASSIC)
    expect(body.selected_option).toBe('Classic')
  })

  it('no options at all: the form still draws, asks no choice, and files the inquiry with the page alone', async () => {
    const { container } = render(<LandingPageView page={page([form([])])} />)
    expect(container.querySelector('#zapytanie')).not.toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Pick your trip' })).toBeNull()
    completeStepOne()
    const body = await sendRestOfForm()
    expect(body.experience_page_id).toBeNull()
    expect(body).not.toHaveProperty('selected_option')
    expect(body.page_slug).toBe('iceland/day-trips')
  })

  it('a hidden form section (the preview still draws its frame): no form and no choice anywhere on the page', () => {
    render(<LandingPageView page={page([{ ...form(unresolved), visible: false }])} preview />)
    expect(screen.queryByRole('radiogroup', { name: 'Pick your trip' })).toBeNull()
    expect(screen.queryByTestId('wizard-step-1')).toBeNull()
  })
})

describe('days on a day-trip page (design pass 2, tj 2026-12-09)', () => {
  // The local seed's "Classic" offer is "Salmon Week" with min_days 3: the form took that minimum
  // and a one-day inquiry could not be sent. Every form on these pages takes 1 day (LANDING_MIN_DAYS).
  const REFS_MIN3: LandingRefs = { ...REFS, offers: { ...REFS.offers, [CLASSIC]: { ...offer(CLASSIC, 'Jon'), minDays: 3, maxDays: 7 } } }
  const choices = [{ label: 'Classic', offer_id: CLASSIC }, { label: 'Big fish', offer_id: null }]

  /** Exact dates, next month: tap the given days of the month on the form's calendar (whichever it is). */
  function tapDays(dayNumbers: number[]) {
    fireEvent.click(screen.getByText('I have exact dates'))
    const calendar = screen.getByTestId(/^(day-pick|date-range)-calendar$/)
    fireEvent.click(within(calendar).getByRole('button', { name: 'Next month' }))
    const next = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1))
    const iso = (d: number) => `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    for (const d of dayNumbers) fireEvent.click(within(calendar).getByText(String(d), { selector: 'button' }))
    return dayNumbers.map(iso)
  }

  it('RED (the bug): ONE day on an option whose offer says min 3 days → the inquiry goes out for 1 day', async () => {
    render(<LandingPageView page={page([form(choices)], REFS_MIN3)} />)
    fireEvent.click(offerRadios()[0]!)
    const [day] = tapDays([10])
    const body = await sendRestOfForm()
    const brief = body.brief as Record<string, unknown>
    expect(brief.days).toBe(1)
    expect(brief.date_from).toBe(day)
    expect(brief).not.toHaveProperty('date_to')
    expect(body.form_type).toBe('inquiry_form')
  })

  it('two separate days (10th and 13th) → those two days, not the span between them', async () => {
    render(<LandingPageView page={page([form(choices)], REFS_MIN3)} />)
    fireEvent.click(offerRadios()[1]!)
    const days = tapDays([10, 13])
    expect(screen.getByTestId('day-pick-label').textContent).toContain('2 days of fishing')
    const body = await sendRestOfForm()
    expect(body.brief).toMatchObject({ dates_mode: 'exact', dates: days, date_from: days[0], date_to: days[1], days: 2 })
  })

  it('flexible: a month and any number of days from 1 — the counter starts at 1 and cannot go below', () => {
    render(<LandingPageView page={page([form(choices)], REFS_MIN3)} />)
    fireEvent.click(offerRadios()[0]!)
    const step = within(screen.getByTestId('wizard-step-1'))
    expect(step.getByText('How many days of fishing?')).toBeTruthy()
    // One more, then one fewer twice: it stops at 1 — the offer's 3 is not the floor.
    const more = step.getByRole('button', { name: 'One more day' })
    const fewer = step.getByRole('button', { name: 'One fewer day' })
    const value = () => more.parentElement!.textContent!.replace(/[^0-9]/g, '')
    fireEvent.click(more)
    fireEvent.click(fewer)
    fireEvent.click(fewer)
    fireEvent.click(fewer)
    expect(value()).toBe('1')
    expect(fewer.hasAttribute('disabled')).toBe(true)
  })
})

describe('empty is absent', () => {
  it('no active testimonial: no section, no "What anglers said"', () => {
    const { container } = render(<LandingPageView page={page([
      section('testimonial', { eyebrow: 'Reviews', heading: 'What anglers said' }),
    ])} />)
    expect(container.querySelector('[data-section-type="testimonial"]')).toBeNull()
    expect(container.textContent).not.toContain('What anglers said')
  })

  it('guides: first name only, no profile link; a guide that does not resolve is not drawn', () => {
    const { container } = render(<LandingPageView page={page([section('guide_portraits', {
      heading: 'Your guides',
      items: [{ guide_id: JON }, { guide_id: '0d9721e8-b825-41c5-a502-e1dac5f8224c' }],
    })], { ...REFS, waters: [water('w-sog', 'Sog', [JON]), water('w-x', 'Somewhere', ['0d9721e8-b825-41c5-a502-e1dac5f8224c'])] })} />)
    // The section and, under it, its water map (design pass 2: outside the section's frame).
    const guides = container.querySelector('[data-section-with-below="guide_portraits"]')!
    expect(guides.querySelector('[data-section-type="guide_portraits"]')!.textContent).toContain('Jon')
    expect(guides.textContent).toContain('Sog')
    // The water of a guide that does not resolve still has its card — without that guide.
    expect(guides.querySelector('#water-w-x')!.textContent).toContain('Somewhere')
    expect(guides.querySelector('#water-w-x')!.textContent).not.toContain('Guides here')
    expect(guides.querySelector('#water-w-sog')!.textContent).toContain('Jon')
    expect(guides.querySelector('a[href^="/guides/"]')).toBeNull()
  })

  it('red (grain in grain, design pass 2): the section draws no grain of its own — one grain layer, from the background', () => {
    const grains = (el: Element) => [el, ...el.querySelectorAll('*')].filter(e => (typeof e.className === 'string' ? e.className : '').split(/\s+/).includes(grainCss.blur!)).length
    const gp = (background: 'grain' | 'cream') => ({ ...section('guide_portraits', { heading: 'Your guides', items: [{ guide_id: JON }] }), background })
    const { container } = render(<LandingPageView page={page([gp('grain')], { ...REFS, waters: [water('w-sog', 'Sog', [JON])] })} />)
    const frame = container.querySelector('[data-section-type="guide_portraits"]')!
    expect(grains(frame)).toBe(1)
    expect(frame.className.split(/\s+/)).toContain(grainCss.blur)
    // The water map sits under the grain block, on the page, not inside it.
    expect(frame.querySelector('[data-slot="water-map"]')).toBeNull()
    expect(container.querySelector('[data-section-with-below="guide_portraits"] > [data-slot="water-map"]')).toBeTruthy()
    cleanup()
    const cream = render(<LandingPageView page={page([gp('cream')])} />).container
    expect(grains(cream.querySelector('[data-section-type="guide_portraits"]')!)).toBe(0)
  })

  it('no guide resolves: the section is not drawn, heading included', () => {
    const { container } = render(<LandingPageView page={page([section('guide_portraits', {
      heading: 'Your guides', items: [{ guide_id: '0d9721e8-b825-41c5-a502-e1dac5f8224c' }],
    })])} />)
    expect(container.textContent).not.toContain('Your guides')
  })

  it('a price row without an amount is not drawn; a fact without a value is not drawn', () => {
    const { container } = render(<LandingPageView page={page([
      section('price_list', { heading: 'Price', items: [
        { label: '1 angler, 1 day', amount_cents: null, currency: 'USD' },
        { label: 'Typical day for two', amount_cents: 100000, amount_to_cents: 150000, currency: 'USD' },
      ] }),
      section('fact_grid', { heading: 'At a glance', items: [{ label: 'Day length', value: null }, { label: 'Pickup', value: 'Your hotel' }] }),
    ])} />)
    expect(container.textContent).not.toContain('1 angler, 1 day')
    expect(container.textContent).toContain('$1,000–1,500')
    expect(container.textContent).not.toContain('Day length')
    expect(container.textContent).toContain('Your hotel')
  })
})

describe('the summary opens the column with the sidebar', () => {
  it('flow sections after it sit next to the sidebar; the first full one ends the column', () => {
    const { container } = render(<LandingPageView page={page([
      section('offer_summary', { items: [{ facts: ['1 day'], promises: ['We answer within 24 h'], price_label: 'From', price_from_cents: 100000, currency: 'USD', price_unit: '/ 2 anglers' }] }),
      section('fact_grid', { heading: 'At a glance', items: [{ label: 'Pickup', value: 'Your hotel' }] }),
      section('faq', { heading: 'Questions anglers ask', background: 'grain', items: [{ question: 'Q?', answer: 'A.' }] }),
    ])} />)
    const aside = container.querySelector('aside')!
    expect(within(aside).getByTestId('landing-sidebar').textContent).toContain('from $1,000')
    expect(within(aside).getByRole('link', { name: 'Check availability' }).getAttribute('href')).toBe('#zapytanie')
    const column = aside.previousElementSibling!
    expect(column.querySelector('[data-section-type="fact_grid"]')).not.toBeNull()
    expect(column.querySelector('[data-section-type="faq"]')).toBeNull()
    expect(container.querySelector('[data-section-type="faq"]')).not.toBeNull()
  })
})

describe('“Your trip so far” under the form’s heading (design pass 2, tj 2026-12-13)', () => {
  const choices = [{ label: 'Classic', offer_id: CLASSIC }, { label: 'Big fish', offer_id: BIG_FISH }]

  it('is drawn once, in the heading’s column — not in the form card — and hidden below lg', () => {
    render(<LandingPageView page={page([form(choices)])} />)
    const summaries = screen.getAllByTestId('inquiry-summary')
    expect(summaries).toHaveLength(1)
    const column = screen.getByTestId('inquiry-summary-column')
    expect(column.contains(summaries[0]!)).toBe(true)
    expect(column.className.split(' ')).toEqual(expect.arrayContaining(['hidden', 'lg:block']))
    // The column sits with the section's heading, and the card holds no summary.
    expect(column.parentElement!.textContent).toContain('Send your inquiry')
    expect(within(screen.getByTestId('inquiry-inline')).queryByTestId('inquiry-summary')).toBeNull()
    expect(column.parentElement!.contains(screen.getByTestId('inquiry-card'))).toBe(false)
  })

  it('follows the answers in the card live: the trip picked, then the month', () => {
    render(<LandingPageView page={page([form(choices)])} />)
    const summary = () => within(screen.getByTestId('inquiry-summary-column')).getByTestId('inquiry-summary')
    expect(within(summary()).getByText('Pick your trip')).toBeTruthy()
    fireEvent.click(offerRadios()[1]!)
    expect(within(summary()).getByText('Big fish')).toBeTruthy()
    const before = summary().textContent
    completeStepOne()
    expect(summary().textContent).not.toBe(before)
  })

  it('a page with no inquiry form draws no summary', () => {
    render(<LandingPageView page={page([section('faq', { heading: 'FAQ', items: [{ question: 'Q?', answer: 'A.' }] })])} />)
    expect(screen.queryByTestId('inquiry-summary')).toBeNull()
    expect(screen.queryByTestId('inquiry-summary-column')).toBeNull()
  })
})

/** The beacons /api/events got, parsed (jsdom has no sendBeacon: a stub records them). */
function captureBeacons(): { beacons: Record<string, unknown>[]; restore: () => void } {
  const beacons: Record<string, unknown>[] = []
  const sendBeacon = vi.fn((_url: string, data: Blob) => { void data.text().then(t => beacons.push(JSON.parse(t) as Record<string, unknown>)); return true })
  Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true })
  return { beacons, restore: () => Reflect.deleteProperty(navigator, 'sendBeacon') }
}
const settle = () => new Promise(r => setTimeout(r, 0))

describe('measurement before the IS campaign (tj 2026-12-14)', () => {
  const unresolved = [{ label: 'Classic', offer_id: null }]
  beforeEach(() => {
    vi.mocked(trackSubmitLeadForm).mockClear()
    window.localStorage.setItem('fa_gclid', JSON.stringify({ value: 'test-day-trips', expires: Date.now() + 60_000 }))
  })
  afterEach(() => { window.localStorage.removeItem('fa_gclid') })

  it('RED (was missing): the public page sends form_open and form_submit with form_type inquiry_form, the gclid, and the Ads conversion', async () => {
    const { beacons, restore } = captureBeacons()
    try {
      render(<LandingPageView page={page([form(unresolved)])} />)
      fireEvent.click(offerRadios()[0]!)
      completeStepOne()
      const body = await sendRestOfForm()
      await waitFor(() => expect(trackSubmitLeadForm).toHaveBeenCalledTimes(1))
      await settle()
      expect(body).toMatchObject({ gclid: 'test-day-trips', page_slug: 'iceland/day-trips', form_type: 'inquiry_form' })
      const forms = beacons.filter(e => e.event === 'form_open' || e.event === 'form_submit')
      expect(forms.map(e => [e.event, e.form_type, e.path])).toEqual([
        ['form_open', 'inquiry_form', '/'],
        ['form_submit', 'inquiry_form', '/'],
      ])
    } finally { restore() }
  })

  it('RED (the preview measured): the admin preview sends the inquiry but no web_events and no Ads conversion', async () => {
    const { beacons, restore } = captureBeacons()
    try {
      render(<LandingPageView page={page([form(unresolved)])} preview />)
      fireEvent.click(offerRadios()[0]!)
      completeStepOne()
      await sendRestOfForm()
      await settle()
      expect(beacons).toEqual([])
      expect(trackSubmitLeadForm).not.toHaveBeenCalled()
    } finally { restore() }
  })
})
