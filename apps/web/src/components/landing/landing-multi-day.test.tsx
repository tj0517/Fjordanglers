// @vitest-environment jsdom
/**
 * FA-7.08 — /iceland/multi-day's sections, drawn by the real page view with fixture data:
 *
 *   ‣ sample plans: the "Lodge" filter shows only Lodge plans; a kind with no plan gets no chip;
 *     a filter with no plans hides the slider instead of drawing it empty; the deck of the next
 *     two cards is gone on the last card; every plan reads "Planned by <first name>"; a plan with
 *     no guide is not drawn (public: nothing; preview: a warning).
 *   ‣ "Plan your trip": no budget field; it sends no brief, page_slug, a labelled message, and the
 *     picked plan's offer; a missing required field is refused before anything is sent.
 *   ‣ the hero's second button is not drawn without its link.
 *   ‣ "Where you stay": no empty card, amounts as cents + currency.
 */
import { describe, it, expect, vi, afterEach, beforeEach, beforeAll } from 'vitest'
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react'
import { landingPageFromRows, type LandingPage, type LandingRefs, type LandingSection } from '@fa/db/shared/landing/page'

vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))
vi.mock('@/lib/gtag', () => ({ trackSubmitLeadForm: vi.fn() }))

import LandingPageView from './landing-page-view'
import { trackSubmitLeadForm } from '@/lib/gtag'
import { PlanSlider } from './sections/plan-slider'
import type { SliderPlan } from '@/lib/landing/sample-plans'
import { rangeLabel } from '@/components/inquiry-wizard/wizard-fields'
import { loadPhoneField } from '@/lib/forms/phone'

// The phone field is fetched on demand; here it is loaded before the forms are drawn (its plain stand-in: phone-field.test.tsx).
beforeAll(() => loadPhoneField())

const JON = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'
const HANA = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c04'
const HIDDEN_GUIDE = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c99'
const OFFER = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202'

const REFS: LandingRefs = {
  // What the data layer hands out: first names only (the full name never leaves it).
  guides: {
    [JON]: { id: JON, firstName: 'Jon', base: 'Reykjavik', photo: null },
    [HANA]: { id: HANA, firstName: 'Hana', base: null, photo: null },
  },
  offers: {
    [OFFER]: {
      id: OFFER, guideFirstName: 'Jon', country: 'Iceland', offerMode: 'custom', currency: 'EUR',
      priceFromCents: null, priceToCents: null, minDays: 3, maxDays: 7, maxAnglersPerGuide: 3, responseSlaHours: 24,
    },
  },
  testimonial: null,
  waters: [],
  // Batch 10: the page's "What you fish for" names, in the panel's order.
  species: ['Brown trout', 'Arctic char'],
}

let n = 0
function section(type: string, overrides: Partial<LandingSection>): LandingSection {
  n += 1
  return {
    id: `s${n}`, type, position: n, visible: true, background: 'cream',
    eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [], ...overrides,
  }
}

type PlanIn = { title: string; kind: 'lodge' | 'mixed' | 'salmon'; guide_id: string | null; offer_id?: string | null; offer_pdf?: string | null; visible?: boolean; days?: number | null; nights?: number | null; base_label?: string | null; price_from_cents?: number | null }

function plansSection(plans: PlanIn[], filters = [
  { kind: 'lodge', label: 'Lodge', tag: 'Lodge' },
  { kind: 'mixed', label: 'Mixed: guided + DIY', tag: 'Mixed' },
  { kind: 'salmon', label: 'Salmon', tag: 'Salmon' },
]) {
  return section('sample_plans', {
    heading: 'Trips from this season',
    items: [{
      all_label: 'All plans', filters,
      planned_by_label: 'Planned by', plan_heading: 'The plan', days_label: 'fishing days', nights_label: 'nights',
      counter_label: 'Option {n} of {total}', price_prefix: 'from', price_note: 'per person',
      plan_cta_label: 'A plan like this', own_trip_label: 'Or build your own trip →', own_trip_href: '#ask',
      plans: plans.map(p => ({
        photo: null, lines: [{ label: 'Base', text: 'a lodge by the river' }], currency: 'EUR',
        days: null, nights: null, base_label: null, price_from_cents: null, offer_id: null, visible: true, ...p,
      })),
    }],
  })
}

const PLANS: PlanIn[] = [
  { title: 'A private trout stream and a riverside lodge', kind: 'lodge', guide_id: JON, days: 5, nights: 6, price_from_cents: 400000, offer_id: OFFER },
  { title: 'The Highlands and the south coast', kind: 'mixed', guide_id: HANA, days: 4, base_label: 'hotels' },
  { title: 'A lodge week on the lakes', kind: 'lodge', guide_id: HANA },
  { title: 'Two guided days, two on your own', kind: 'mixed', guide_id: null },        // no guide → not drawn
  { title: 'A hidden lodge plan', kind: 'lodge', guide_id: JON, visible: false },       // hidden → not drawn
  { title: 'A plan of a guide who is not active', kind: 'lodge', guide_id: HIDDEN_GUIDE }, // unresolved → not drawn
]

const planForm = () => section('plan_form', { heading: 'Plan your trip', background: 'grain', body: 'Each trip is offered and run by an independent local guide.' })

function page(sections: LandingSection[], over: Partial<LandingPage> = {}): LandingPage {
  return {
    id: 'p1', hubSlug: 'iceland', slug: 'multi-day', metaTitle: 't', metaDescription: 'd', h1: 'Multi-day fishing trips in Iceland',
    heroDescription: null, heroGallery: [], cta: { label: 'Plan your trip', href: '#ask' }, cta2: null,
    visible: false, updatedAt: '2026-12-08T00:00:00Z', sections, refs: REFS, ...over,
  }
}

const slides = () => screen.queryAllByTestId('plan-slide')
const kinds = () => slides().map(s => s.querySelector('article')!.getAttribute('data-plan-kind'))
const chip = (name: string) => within(screen.getByTestId('plan-filters')).getByRole('button', { name })

beforeEach(() => { n = 0 })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('sample_plans — filters', () => {
  it('"Lodge" shows only the Lodge plans; "All" shows every drawn plan again', () => {
    render(<LandingPageView page={page([plansSection(PLANS), planForm()])} />)
    expect(kinds()).toEqual(['lodge', 'mixed', 'lodge'])

    fireEvent.click(chip('Lodge'))
    expect(kinds()).toEqual(['lodge', 'lodge'])
    expect(chip('Lodge').getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(chip('Mixed: guided + DIY'))
    expect(kinds()).toEqual(['mixed'])

    fireEvent.click(chip('All plans'))
    expect(kinds()).toEqual(['lodge', 'mixed', 'lodge'])
  })

  it('a kind with no plan shown gets no chip (Salmon here)', () => {
    render(<LandingPageView page={page([plansSection(PLANS), planForm()])} />)
    const names = within(screen.getByTestId('plan-filters')).getAllByRole('button').map(b => b.textContent)
    expect(names).toEqual(['All plans', 'Lodge', 'Mixed: guided + DIY'])
  })

  it('a filter with no plans hides the slider instead of drawing it empty', () => {
    const plan = (kind: SliderPlan['kind'], title: string): SliderPlan => ({
      key: title, kind, tag: null, title, photo: null, guideFirstName: 'Jon', guidePhoto: null, chips: [], lines: [], price: null, offerId: null,
    })
    // Chips handed in directly, including one for a kind with no plan (the section never draws one).
    render(
      <PlanSlider
        plans={[plan('lodge', 'L1'), plan('mixed', 'M1')]}
        filters={[{ key: 'all', label: 'All plans' }, { key: 'lodge', label: 'Lodge' }, { key: 'salmon', label: 'Salmon' }]}
        labels={{ plannedBy: 'Planned by', planHeading: null, counter: null, priceNote: null, planCta: null, ownTrip: null }}
        formHref="#ask"
      />,
    )
    expect(screen.getByTestId('plan-slider')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Salmon' }))
    expect(screen.queryByTestId('plan-slider')).toBeNull()
    expect(screen.queryByTestId('plan-dots')).toBeNull()
    expect(slides()).toEqual([])
  })
})

describe('sample_plans — the deck, dots, guide names', () => {
  it('shows the next two cards under the current one, one on the second-to-last, none on the last', () => {
    render(<LandingPageView page={page([plansSection(PLANS), planForm()])} />)
    const deck = () => screen.queryAllByTestId('plan-deck-card')
    const gutter = () => screen.getByTestId('plan-slider').style.paddingRight
    expect(deck()).toHaveLength(2)
    expect(gutter()).toBe('40px')
    expect(screen.getByText('Option 1 of 3')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Next plan' }))
    expect(deck()).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Next plan' }))
    expect(deck()).toHaveLength(0)
    // The track keeps its width on the last card (a narrower deck would leave the scroll short).
    expect(gutter()).toBe('40px')
    expect((screen.getByRole('button', { name: 'Next plan' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByTestId('plan-slider').getAttribute('data-index')).toBe('2')

    fireEvent.click(screen.getByRole('button', { name: '1 / 3' }))
    expect(deck()).toHaveLength(2)
  })

  it('every plan reads "Planned by <first name>", and the chips are built from the panel\'s units', () => {
    render(<LandingPageView page={page([plansSection(PLANS), planForm()])} />)
    expect(screen.getAllByTestId('planned-by').filter(el => el.closest('[aria-hidden="true"]') == null).map(el => el.textContent))
      .toEqual(['Planned by Jon', 'Planned by Hana', 'Planned by Hana'])
    const first = slides()[0]!
    expect(within(first).getByText('5 fishing days')).toBeTruthy()
    expect(within(first).getByText('6 nights')).toBeTruthy()
    expect(within(first).getByText('from €4,000')).toBeTruthy()
    expect(within(slides()[1]!).getByText('hotels')).toBeTruthy()
    // No price → no "per person" note either.
    expect(within(first).getByText('per person')).toBeTruthy()
    expect(within(slides()[1]!).queryByTestId('plan-price')).toBeNull()
    expect(within(slides()[1]!).queryByText('per person')).toBeNull()
  })

  it('no plan with a guide: the public page draws nothing, the preview a warning', () => {
    const none = plansSection([{ title: 'Two guided days', kind: 'mixed', guide_id: null }])
    const { unmount } = render(<LandingPageView page={page([none])} />)
    expect(screen.queryByText('Trips from this season')).toBeNull()
    expect(screen.queryByTestId('sample-plans-warning')).toBeNull()
    unmount()
    render(<LandingPageView page={page([none])} preview />)
    expect(screen.getByTestId('sample-plans-warning')).toBeTruthy()
  })
})

describe('plan_form — "Plan your trip" (in steps, design pass 2 batch 8)', () => {
  const form = () => screen.getByTestId('plan-form')
  const fill = (label: RegExp, value: string) => fireEvent.change(within(form()).getByLabelText(label), { target: { value } })
  const pickDays = (label: string) => fireEvent.click(within(form()).getByLabelText(label))
  const cont = () => fireEvent.click(within(form()).getByTestId('form-steps-continue'))
  const back = () => fireEvent.click(within(form()).getByTestId('form-steps-back'))
  const stepNow = () => form().getAttribute('data-step')

  /** A flexible month on the form's calendar: next month's tile; returns its line in the message. */
  function pickMonth(): string {
    const next = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1))
    const month = next.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
    const tile = within(within(form()).getByTestId('month-grid')).getAllByText(month)[0]!
    fireEvent.click(tile)
    return `Flexible — ${month} ${next.getUTCFullYear()}`
  }

  /** Step 1 (the trip), then on: step 2 has nothing required, step 3 is the contact. */
  function fillTrip(): string {
    const when = pickMonth()
    pickDays('4–7 days')
    fill(/^Anglers/, '2')
    return when
  }
  function fillContact() {
    fill(/Your name/, 'Anna Angler')
    fill(/E-mail/, 'anna@example.com')
    fill(/^Phone/, '+48 600 100 200')
  }
  function toContact() {
    fillTrip(); cont()     // → 2
    cont()                 // → 3
  }

  // Measurement before the IS campaign (tj 2026-12-14): form_open / form_submit with the form type,
  // the gclid on the inquiry, the Ads conversion — and none of it from the admin preview.
  async function sendWithBeacons(preview: boolean): Promise<{ beacons: Record<string, unknown>[]; body: Record<string, unknown> }> {
    vi.mocked(trackSubmitLeadForm).mockClear()
    window.localStorage.setItem('fa_gclid', JSON.stringify({ value: 'test-multi-day', expires: Date.now() + 60_000 }))
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }))
    const beacons: Record<string, unknown>[] = []
    Object.defineProperty(navigator, 'sendBeacon', {
      value: (_url: string, data: Blob) => { void data.text().then(t => beacons.push(JSON.parse(t) as Record<string, unknown>)); return true },
      configurable: true,
    })
    try {
      render(<LandingPageView page={page([planForm()])} preview={preview} />)
      toContact(); fillContact(); cont()
      await screen.findByTestId('plan-form-done')
      await new Promise(r => setTimeout(r, 0))
      return { beacons, body: JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)) as Record<string, unknown> }
    } finally {
      Reflect.deleteProperty(navigator, 'sendBeacon')
      window.localStorage.removeItem('fa_gclid')
    }
  }

  it('RED (was missing): the public page sends form_open and form_submit (plan_form), the gclid and the Ads conversion', async () => {
    const { beacons, body } = await sendWithBeacons(false)
    expect(body).toMatchObject({ gclid: 'test-multi-day', page_slug: 'iceland/multi-day', form_type: 'plan_form' })
    expect(beacons.filter(e => e.event === 'form_open' || e.event === 'form_submit').map(e => [e.event, e.form_type]))
      .toEqual([['form_open', 'plan_form'], ['form_submit', 'plan_form']])
    expect(trackSubmitLeadForm).toHaveBeenCalledTimes(1)
  })

  it('RED (the preview measured): the admin preview sends the inquiry, no web_events, no Ads conversion', async () => {
    const { beacons, body } = await sendWithBeacons(true)
    expect(body.page_slug).toBe('iceland/multi-day')
    expect(beacons).toEqual([])
    expect(trackSubmitLeadForm).not.toHaveBeenCalled()
  })

  it('three steps from the step map: the trip, the details, the contact — the fields in that order, no budget', () => {
    render(<LandingPageView page={page([planForm()])} />)
    expect(form().textContent).not.toMatch(/budget|price/i)
    const names = (step: number) => [...new Set(Array.from(form().querySelectorAll(`[data-form-step="${step}"] input, [data-form-step="${step}"] select, [data-form-step="${step}"] textarea`)).map(el => el.getAttribute('name')))]
    expect(names(1)).toEqual(['plan-dates-mode', 'plan-month', 'days', 'anglers', 'nonAnglers'])
    // The dates are the site's calendar (the v2 offer page's), not a text field.
    expect(form().querySelector('[data-form-step="1"] [data-field="dateWindow"] input[type="text"]')).toBeNull()
    expect(names(2)).toEqual(['experience', 'plan-wading', 'plan-species', 'stay'])
    expect(names(3)).toEqual(['name', 'email', 'phoneCountry', 'phone', 'country', 'newsletter'])
    expect(within(screen.getByTestId('form-steps-progress')).getAllByRole('listitem').map(li => li.textContent)).toEqual(['1. Your trip', '2. Details', '3. Contact'])
    // Only the step on screen can be reached; the others are inert.
    expect(form().querySelector('[data-form-step="2"]')!.hasAttribute('inert')).toBe(true)
  })

  it('RED: "Continue" checks only the step it is on — errors at its fields, nothing from later steps, nothing sent', () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    render(<LandingPageView page={page([planForm()])} />)
    cont()
    expect(stepNow()).toBe('1')
    expect(screen.getByText('Pick your dates, or a month.')).toBeTruthy()
    expect(screen.getByText('How many days of fishing.')).toBeTruthy()
    expect(screen.getByText('How many anglers (1–20).')).toBeTruthy()
    expect(screen.queryByText('Your name.')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()

    fillTrip()
    fill(/^Anglers/, '0')                        // out of range
    cont()
    expect(stepNow()).toBe('1')
    expect(screen.getByText('How many anglers (1–20).')).toBeTruthy()
    fill(/^Anglers/, '2')
    cont()
    expect(stepNow()).toBe('2')
  })

  it('RED: a missing name on the contact step is refused before anything is sent', () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    render(<LandingPageView page={page([planForm()])} />)
    toContact()
    expect(stepNow()).toBe('3')
    fill(/E-mail/, 'anna@example.com')           // no name
    cont()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.getByText('Your name.')).toBeTruthy()
    expect(within(form()).getByTestId('form-steps-continue').textContent).toBe('Send inquiry')
  })

  // The wizard's rule and message: optional (tj 2026-12-23), but a typed number has to be right.
  it.each([
    ['a number too short for its country', '+48 600', 'Check the number: it looks too short or has a digit wrong.'],
    ['a US number too short', '94187', 'Check the number: it looks too short or has a digit wrong.'],
  ])('RED: %s on the contact step → nothing sent, the error shown, focus on the phone field', (_, phone, message) => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    render(<LandingPageView page={page([planForm()])} />)
    toContact()
    fill(/Your name/, 'Anna Angler')
    fill(/E-mail/, 'anna@example.com')
    fill(/^Phone/, phone)
    cont()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(stepNow()).toBe('3')
    expect(within(form()).getByText(message)).toBeTruthy()
    expect(document.activeElement).toBe(within(form()).getByLabelText(/^Phone/))
  })

  it('the phone is optional (tj 2026-12-23): labelled so, nothing under it, and left empty the inquiry goes out with no number', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }))
    render(<LandingPageView page={page([planForm()])} />)
    toContact()
    fill(/Your name/, 'Ann Angler')
    fill(/E-mail/, 'ann@example.com')
    const phone = within(form()).getByLabelText('Phone (optional)')
    expect(phone.getAttribute('aria-describedby')).toBeNull()
    expect(form().querySelector('[data-field="phone"]')?.textContent).not.toMatch(/SMS|\*/)
    cont()
    await screen.findByTestId('plan-form-done')
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toHaveProperty('angler_phone', null)
  })

  it('a wrong number stops the form; the field cleared loses the error and lets the inquiry through', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }))
    render(<LandingPageView page={page([planForm()])} />)
    toContact()
    fill(/Your name/, 'Ann Angler')
    fill(/E-mail/, 'ann@example.com')
    fill(/^Phone/, '94187')
    cont()
    const error = within(form()).getByText('Check the number: it looks too short or has a digit wrong.')
    expect(document.getElementById(within(form()).getByLabelText(/^Phone/).getAttribute('aria-describedby') ?? '')).toBe(error)
    expect(fetchMock).not.toHaveBeenCalled()
    fill(/^Phone/, '')
    expect(within(form()).queryByRole('alert')).toBeNull()
    cont()
    await screen.findByTestId('plan-form-done')
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toHaveProperty('angler_phone', null)
  })

  it('an edited field loses its error at once, before the next "Continue"; the others keep theirs', () => {
    render(<LandingPageView page={page([planForm()])} />)
    const gone = (message: string, left: number) => {
      expect(within(form()).queryByText(message)).toBeNull()
      expect(within(form()).queryAllByRole('alert')).toHaveLength(left)
    }
    fill(/^Not fishing/, '99')
    cont()
    expect(within(form()).getAllByRole('alert')).toHaveLength(4)
    pickMonth(); gone('Pick your dates, or a month.', 3)
    pickDays('4–7 days'); gone('How many days of fishing.', 2)
    fill(/^Anglers/, '2'); gone('How many anglers (1–20).', 1)
    fill(/^Not fishing/, '1'); gone('0–20.', 0)
    cont(); cont()
    fill(/^Phone/, '94187')
    cont()
    expect(within(form()).getAllByRole('alert')).toHaveLength(3)
    fill(/Your name/, 'A'); gone('Your name.', 2)
    fill(/E-mail/, 'a'); gone('An address we can reply to.', 1)
    fill(/^Phone/, '941875'); gone('Check the number: it looks too short or has a digit wrong.', 0)
  })

  describe('the newsletter checkbox on the contact step (FA-7.21)', () => {
    const THANKS = 'One more thing: if you are not on our list yet, open the email we sent you to confirm the newsletter.'
    const box = () => within(form()).getByRole('checkbox', { name: /^Send me FjordAnglers news by email/ }) as HTMLInputElement

    it('is last on the step, unticked and not required; the whole row toggles it, the policy link does not', () => {
      render(<LandingPageView page={page([planForm()])} />)
      toContact()
      expect(box().checked).toBe(false)
      expect(box().required).toBe(false)
      const row = box().closest('label')!
      const fields = [...form().querySelectorAll('[data-form-step="3"] input, [data-form-step="3"] select')]
      expect(fields[fields.length - 1]).toBe(box())
      expect(row.textContent).toBe('Send me FjordAnglers news by email: new trips, open dates and reports from the water. Unsubscribe anytime. Privacy policy')
      // Only the offer's form says who gets the details.
      expect(form().textContent).not.toContain('We share your details')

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
      render(<LandingPageView page={page([planForm()])} />)
      toContact()
      fillContact()
      if (ticked) fireEvent.click(box())
      cont()
      const done = await screen.findByTestId('plan-form-done')
      expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toHaveProperty('newsletter', ticked)
      expect(within(done).queryAllByText(THANKS)).toHaveLength(lines)
    })
  })

  it('"Back" keeps every answer', () => {
    render(<LandingPageView page={page([planForm()])} />)
    fillTrip(); cont()
    fireEvent.click(within(form()).getByLabelText('Arctic char'))
    back()
    expect(stepNow()).toBe('1')
    expect(within(within(form()).getByTestId('month-grid')).getAllByRole('radio').filter(r => (r as HTMLInputElement).checked)).toHaveLength(1)
    expect((within(form()).getByLabelText('4–7 days') as HTMLInputElement).checked).toBe(true)
    cont()
    expect((within(form()).getByLabelText('Arctic char') as HTMLInputElement).checked).toBe(true)
  })

  it('sends the same request as before the steps: no offer and no brief, page_slug, party_size, a labelled message', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 'i1', status: 'new' }), { status: 201 }))
    render(<LandingPageView page={page([planForm()])} />)
    const when = fillTrip(); cont()
    fireEvent.change(within(form()).getByLabelText(/Where to stay/), { target: { value: 'Not sure yet' } })
    fireEvent.click(within(form()).getByLabelText(/Easy access, please/))
    fireEvent.click(within(form()).getByLabelText('Brown trout'))
    fireEvent.click(within(form()).getByLabelText('Arctic char'))
    cont()
    fillContact()
    cont()
    await screen.findByTestId('plan-form-done')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)) as Record<string, unknown>
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/inquiries')
    expect(body).toMatchObject({
      experience_page_id: null, page_slug: 'iceland/multi-day', party_size: 2,
      angler_name: 'Anna Angler', angler_email: 'anna@example.com', trip_notes_extra: '',
      message: `Date window: ${when}\nDays of fishing: 4–7 days\nWading: easy access\nSpecies: Brown trout, Arctic char\nWhere to stay: Not sure yet`,
      trip_length: '4-7', form_type: 'plan_form',
    })
    expect(Object.keys(body).sort()).toEqual([
      'angler_country', 'angler_email', 'angler_name', 'angler_phone', 'angler_phone_country', 'experience_page_id', 'first_referrer_host',
      'first_touch_at', 'form_elapsed_ms', 'form_type', 'gclid', 'landing_path', 'message', 'newsletter', 'page_slug', 'party_size', 'requested_dates',
      'trip_length', 'trip_notes_extra', 'utm',
    ])
    expect(body).not.toHaveProperty('brief')
    expect(typeof body.form_elapsed_ms).toBe('number')
  })

  it('exact dates: a first-to-last range on the calendar goes out as the "Date window" line, same fields as before', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }))
    render(<LandingPageView page={page([planForm()])} />)
    fireEvent.click(within(form()).getByLabelText('I have exact dates'))
    const calendar = within(form()).getByTestId('date-range-calendar')
    fireEvent.click(within(calendar).getByRole('button', { name: 'Next month' }))
    fireEvent.click(within(calendar).getByText('10', { selector: 'button' }))
    fireEvent.click(within(calendar).getByText('14', { selector: 'button' }))
    const next = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 10))
    const label = rangeLabel(next.toISOString().slice(0, 10), 5)
    expect(within(calendar).getByTestId('date-range-label').textContent).toBe(label)
    pickDays('4–7 days'); fill(/^Anglers/, '2')
    cont(); cont(); fillContact(); cont()
    await screen.findByTestId('plan-form-done')
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)) as Record<string, unknown>
    expect(body.message).toBe(`Date window: ${label}\nDays of fishing: 4–7 days`)
    expect(body.requested_dates).toEqual([])
    expect(body).not.toHaveProperty('brief')
  })

  it('days (design pass 2): every choice from 1 day, no minimum', () => {
    render(<LandingPageView page={page([planForm()])} />)
    const values = Array.from(form().querySelectorAll<HTMLInputElement>('input[name="days"]')).map(o => o.value)
    expect(values).toEqual(['1', '2-3', '4-7', '7+'])
  })

  it('1 day of fishing is sent as trip_length 1', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }))
    render(<LandingPageView page={page([planForm()])} />)
    fillTrip()
    pickDays('1 day')
    cont(); cont()
    fillContact(); cont()
    await screen.findByTestId('plan-form-done')
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)) as Record<string, unknown>
    expect(body).toMatchObject({ trip_length: '1', form_type: 'plan_form' })
    expect(String(body.message)).toContain('Days of fishing: 1 day')
  })

  it('"A plan like this" names the plan in the form and files it against the plan\'s offer', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }))
    render(<LandingPageView page={page([plansSection(PLANS), planForm()])} />)
    fireEvent.click(within(slides()[0]!).getByRole('link', { name: 'A plan like this' }))
    expect(within(screen.getByTestId('plan-form-picked')).getByText('A private trout stream and a riverside lodge')).toBeTruthy()

    const when = fillTrip(); cont(); cont(); fillContact(); cont()
    await screen.findByTestId('plan-form-done')
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)) as Record<string, unknown>
    expect(body.experience_page_id).toBe(OFFER)
    expect(body.message).toBe(`Plan: A private trout stream and a riverside lodge (planned by Jon)\nDate window: ${when}\nDays of fishing: 4–7 days`)
  })

  it('a plan without an offer: no offer sent, the plan named in the message', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }))
    render(<LandingPageView page={page([plansSection(PLANS), planForm()])} />)
    fireEvent.click(within(slides()[1]!).getByRole('link', { name: 'A plan like this' }))
    toContact(); fillContact(); cont()
    await screen.findByTestId('plan-form-done')
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)) as Record<string, unknown>
    expect(body.experience_page_id).toBeNull()
    expect(String(body.message)).toMatch(/^Plan: The Highlands and the south coast \(planned by Hana\)\n/)
  })

  it('the funnel: form_step_view when a step shows, form_step_complete when it passes — step and form type, once each', () => {
    const beacons: Record<string, unknown>[] = []
    const sendBeacon = vi.fn((_url: string, data: Blob) => { void data.text().then(t => beacons.push(JSON.parse(t) as Record<string, unknown>)); return true })
    Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true })
    try {
      render(<LandingPageView page={page([planForm()])} />)
      cont()                                     // refused: no complete
      fillTrip(); cont()                         // complete 1, view 2
      back(); cont()                             // view 1 / complete 1 / view 2 again: not counted twice
      const urls = sendBeacon.mock.calls.map(c => c[0])
      expect(new Set(urls)).toEqual(new Set(['/api/events']))
      return Promise.resolve().then(() => new Promise(r => setTimeout(r, 0))).then(() => {
        expect(beacons.map(b => [b.event, b.step, b.form_type])).toEqual([
          ['form_step_view', 1, 'plan_form'],
          ['form_open', undefined, 'plan_form'],   // the first touch of the form, once
          ['form_step_complete', 1, 'plan_form'],
          ['form_step_view', 2, 'plan_form'],
        ])
      })
    } finally {
      Reflect.deleteProperty(navigator, 'sendBeacon')
    }
  })
})

describe('hero — the second button (decision 3)', () => {
  it('RED: an empty link draws no second button; a set one draws it', () => {
    const { unmount } = render(<LandingPageView page={page([], { cta2: null })} />)
    expect(screen.queryByTestId('hero-cta2')).toBeNull()
    expect(within(screen.getByTestId('hero-buttons')).getAllByRole('link').map(a => a.textContent)).toEqual(['Plan your trip'])
    unmount()
    render(<LandingPageView page={page([], { cta2: { label: 'Book a call', href: '#ask' } })} />)
    expect(screen.getByTestId('hero-cta2').getAttribute('href')).toBe('#ask')
    expect(within(screen.getByTestId('hero-buttons')).getAllByRole('link').map(a => a.textContent)).toEqual(['Plan your trip', 'Book a call'])
  })
})

describe('hero — the second button from the page row', () => {
  const row = (cta2_label: string | null, cta2_href: string | null): Parameters<typeof landingPageFromRows>[0] => ({
    id: 'p1', hub_slug: 'iceland', slug: 'multi-day', meta_title: 't', meta_description: 'd', h1: 'h', hero_description: null,
    hero_gallery: [], cta_label: 'Plan your trip', cta_href: '#ask', cta2_label, cta2_href, back_href: null, hero_style: 'gallery', visible: false,
    created_at: '2026-12-08T00:00:00Z', updated_at: '2026-12-08T00:00:00Z',
  })
  it('RED: a label with an empty link is no button (the starter content leaves both empty)', () => {
    expect(landingPageFromRows(row(null, null), [], 'http://127.0.0.1:54421').cta2).toBeNull()
    expect(landingPageFromRows(row('Book a call', null), [], 'http://127.0.0.1:54421').cta2).toBeNull()
    expect(landingPageFromRows(row('Book a call', '  '), [], 'http://127.0.0.1:54421').cta2).toBeNull()
    expect(landingPageFromRows(row('Book a call', '#ask'), [], 'http://127.0.0.1:54421').cta2).toEqual({ label: 'Book a call', href: '#ask' })
  })
})

describe('photo_split — "Where you stay"', () => {
  it('draws the points and the card; an amount is cents + currency; a row with nothing is not drawn', () => {
    render(<LandingPageView page={page([section('photo_split', {
      eyebrow: 'Where you stay', heading: 'Your guide picks the place.',
      items: [{
        points: [{ title: 'A house by the water', text: null }, { title: 'Or keep your own base', text: 'Your guide plans around it.' }],
        photo: null, card_title: 'A house by the river', card_meta: null, card_badge: 'In an offer',
        card_rows: [
          { label: 'Kitchen, Wi-Fi, washing', value: 'Included', amount_cents: null, currency: 'EUR', approx: false },
          { label: 'Extra night before', value: null, amount_cents: 25000, currency: 'EUR', approx: true },
          { label: 'Empty row', value: null, amount_cents: null, currency: 'EUR', approx: false },
        ],
        note_title: null, note_text: null,
      }],
    })])} />)
    const card = screen.getByTestId('photo-split-card')
    expect(within(card).getByText('~€250')).toBeTruthy()
    expect(within(card).queryByText('Empty row')).toBeNull()
    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual(['1A house by the water', '2Or keep your own baseYour guide plans around it.'])
  })
})

// Design pass 9–10 (tj 2026-12-08): the slide's "See details" opens the plan's offer PDF; no PDF, no button.
describe('sample_plans — the offer PDF', () => {
  it('a plan with a PDF has "See details", which opens the pop-up with the PDF and its download', () => {
    render(<LandingPageView page={page([plansSection([
      { ...PLANS[0]!, offer_pdf: 'iceland/multi-day/offer.pdf' },
      PLANS[1]!,
    ])])} />)
    const [withPdf, withoutPdf] = slides()
    expect(within(withoutPdf!).queryByTestId('plan-pdf-details')).toBeNull()
    fireEvent.click(within(withPdf!).getByTestId('plan-pdf-details'))
    const popup = screen.getByTestId('plan-pdf-popup')
    expect(within(popup).getByTestId('plan-pdf-frame').getAttribute('src')).toMatch(/\/storage\/v1\/object\/public\/landing\/iceland\/multi-day\/offer\.pdf$/)
    expect(within(popup).getByTestId('plan-pdf-open').getAttribute('target')).toBe('_blank')
    expect(within(popup).getByTestId('plan-pdf-download').getAttribute('href')).toMatch(/offer\.pdf\?download=A-private-trout-stream-and-a-riverside-lodge\.pdf$/)
  })

  it('red: a path that is not a relative object path is refused by the schema, so the slide has no button', () => {
    render(<LandingPageView page={page([plansSection([{ ...PLANS[0]!, offer_pdf: '../secret.pdf' }])], { visible: true })} />)
    expect(screen.queryByTestId('plan-pdf-details')).toBeNull()
  })
})

// Design pass 2 (tj 2026-12-09): pass 11's column width on pages without a sidebar is undone — the
// width depends on the page's layout (a sidebar or not), never on the section.
describe('a page without a sidebar — full width, full grids', () => {
  const steps = (n: number) => section('step_cards', { heading: 'How we plan your trip', items: Array.from({ length: n }, (_, i) => ({ title: `Step ${i + 1}`, label: null, text: null })) })
  const icons = section('icon_cards', { heading: 'One guide, start to finish', items: ['A', 'B', 'C'].map(title => ({ icon: 'person', title, text: null })) })
  const grid = (container: HTMLElement, type: string) => container.querySelector(`[data-section-type="${type}"] [data-testid="card-grid"]`)!.className

  it('red: no wrapper narrows a section; 4 steps = 4 in a row on a wide screen, 3 icon cards = 3', () => {
    const { container } = render(<LandingPageView page={page([icons, steps(4)])} />)
    expect(container.querySelector('[data-column-width]')).toBeNull()
    expect(grid(container, 'step_cards')).toContain('lg:grid-cols-4')
    expect(grid(container, 'icon_cards')).toContain('md:grid-cols-3')
  })

  it('a page with a sidebar keeps the same sections in its column, two cards a row (unchanged)', () => {
    const { container } = render(<LandingPageView page={page([
      section('offer_summary', { items: [{ facts: ['1 day'], promises: ['We answer within 24 h'], price_label: 'From', price_from_cents: 100000, currency: 'USD', price_unit: '/ 2 anglers' }] }),
      icons, steps(4),
    ])} />)
    expect(grid(container, 'step_cards')).not.toContain('grid-cols-4')
    expect(grid(container, 'icon_cards')).not.toContain('grid-cols-3')
    expect(grid(container, 'step_cards')).toContain('sm:grid-cols-2')
  })
})

// Design pass 2 (tj 2026-12-09): "What a trip costs" takes the same cards as Price on day-trips /
// salmon-day — a main .b3d card and cream 3D part cards, every field from the panel.
describe('price cards — "What a trip costs"', () => {
  const row = (over: Record<string, unknown>) => ({ label: 'x', currency: 'EUR', from_prefix: false, amount_cents: null, amount_to_cents: null, ...over })

  it('a main card with no amount draws its title, text and icon, and no empty amount', () => {
    render(<LandingPageView page={page([section('price_list', { heading: 'What a trip costs', items: [
      row({ label: 'A trip, priced per plan', card: 'main', text: 'Every plan comes with a breakdown.', icon: 'group' }),
    ] })])} />)
    const main = screen.getByTestId('price-main')
    expect(main.className).toContain('b3d')
    expect(main.textContent).toContain('A trip, priced per plan')
    expect(main.textContent).toContain('Every plan comes with a breakdown.')
    expect(within(main).getByTestId('price-main-icon')).toBeTruthy()
    expect(main.textContent).not.toMatch(/€|EUR/)
  })

  it('red: five part cards are five cards (no limit of three), each cream 3D; an empty field is not drawn', () => {
    render(<LandingPageView page={page([section('price_list', { heading: 'What a trip costs', items: [
      row({ label: '3–4 days, own base', card: 'main', amount_cents: 180000, from_prefix: true, unit: 'per person' }),
      ...['Guide', 'Licences', 'Lodge', 'Transfers', 'Paid separately'].map((label, i) => row({ label, card: 'part', text: i === 0 ? 'Your guide, every day.' : null, icon: i === 0 ? 'guide' : null })),
    ] })])} />)
    const parts = within(screen.getByTestId('price-parts')).getAllByRole('listitem')
    expect(parts.map(p => p.textContent)).toEqual(['GuideYour guide, every day.', 'Licences', 'Lodge', 'Transfers', 'Paid separately'])
    expect(parts.every(p => p.className.includes('b3d-cream'))).toBe(true)
    expect(parts[1]!.querySelector('svg')).toBeNull()
    expect(screen.getByTestId('price-main').textContent).toContain('from €1,800')
  })
})

// Design pass 2: "Your guides" centred on every page, for 1–4 guides.
describe('guide portraits — centred', () => {
  it.each([1, 2, 3, 4])('%i guide(s): the row is centred, each portrait as wide as its column', count => {
    const guides = Object.fromEntries(Array.from({ length: count }, (_, i) => {
      const id = `9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9d0${i}`
      return [id, { id, firstName: `G${i}`, base: null, photo: null }]
    }))
    render(<LandingPageView page={page([section('guide_portraits', { heading: 'Your guides', items: Object.keys(guides).map(guide_id => ({ guide_id })) })], { refs: { ...REFS, guides } })} />)
    const row = screen.getByTestId('guide-portraits')
    expect(row.className).toContain('justify-center')
    expect(row.className).toContain('mx-auto')
    expect(row.getAttribute('data-columns')).toBe(String(count))
    expect(row.children).toHaveLength(count)
  })
})
