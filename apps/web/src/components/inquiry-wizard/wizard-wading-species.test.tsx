// @vitest-environment jsdom
/**
 * Design pass 2, batch 10 (tj 2026-12-09) — the Details step's two questions in the inquiry form
 * (the page's card, its pop-up and the v2 offer page run this one form):
 *
 *   • "How do you feel about wading and walking?" replaces "How much walking…" and "Is wading…";
 *     optional, with a note folded under a link;
 *   • "What would you like to catch?" offers the page's species, several, plus "No preference" —
 *     which clears the species, and a species clears it;
 *   • both go into the brief (`wading`, `wading_note`, `species` / `species_any`), nothing when skipped;
 *   • the texts are the form's from /admin, the defaults when empty.
 */

import { describe, it, expect, afterEach, beforeEach, vi, beforeAll } from 'vitest'
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { InquiryInline, InquiryWizardProvider, type InquiryWizardPage } from './inquiry-wizard'
import { formTexts } from '@fa/db/shared/forms/form-texts'
import { loadPhoneField } from '@/lib/forms/phone'

// The phone field is fetched on demand; here it is loaded before the forms are drawn (its plain stand-in: phone-field.test.tsx).
beforeAll(() => loadPhoneField())

const PAGE: InquiryWizardPage = {
  experiencePageId:   '770e8400-e29b-41d4-a716-446655440222',
  experienceName:     'Seed Salmon Week',
  country:            'Iceland',
  responseSlaHours:   24,
  licenseUrl:         null,
  minDays:            1,
  maxDays:            null,
  maxAnglersPerGuide: 2,
  species:            ['Brown trout', 'Arctic char', 'Atlantic salmon'],
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  window.sessionStorage.clear()
  fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'inq-1', status: 'new' }) })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

function openDetails(page: InquiryWizardPage = PAGE) {
  render(<InquiryWizardProvider page={page}><InquiryInline /></InquiryWizardProvider>)
  const next = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1))
  const month = next.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
  const tile = [...screen.getAllByText(month)].find(el => el.parentElement?.textContent === `${month}${next.getUTCFullYear()}`)!
  fireEvent.click(tile)
  fireEvent.click(screen.getByText(/Continue →/))
  fireEvent.click(screen.getByText('Some experience'))
}

async function send(): Promise<Record<string, unknown>> {
  fireEvent.click(screen.getByTestId('wizard-next'))
  fireEvent.change(screen.getByLabelText(/First name/), { target: { value: 'Anna' } })
  fireEvent.change(screen.getByLabelText(/Last name/), { target: { value: 'Angler' } })
  fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: 'anna@angler.test' } })
  fireEvent.change(screen.getByLabelText(/Travelling from/), { target: { value: 'PL' } })
  fireEvent.change(screen.getByLabelText(/^Phone/), { target: { value: '+48 600 100 200' } })
  fireEvent.click(screen.getByTestId('wizard-next'))
  await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  return (JSON.parse(fetchMock.mock.calls[0][1].body as string) as { brief: Record<string, unknown> }).brief
}

const speciesBox = (s: string) => within(screen.getByTestId('species-pick')).getByLabelText(s) as HTMLInputElement

describe('the Details step — wading and species', () => {
  it('the pop-up names step 2 "Your fishing", like the card\'s progress bar (tj 2026-12-13)', () => {
    openDetails()
    expect(screen.getByRole('heading', { level: 2, name: 'Your fishing' })).toBeTruthy()
    expect(screen.queryByText('You as an angler')).toBeNull()
  })

  it('the skill question is "How much have you fished?" — not a second "Your fishing" under the heading (tj 2026-12-13)', () => {
    openDetails()
    expect(screen.getByText('How much have you fished?')).toBeTruthy()
    expect(screen.getAllByText('Your fishing')).toHaveLength(1)
  })

  it('asks the two new questions (optional), not the old walking / wading ones', () => {
    openDetails()
    expect(screen.getByText('How do you feel about wading and walking?')).toBeTruthy()
    expect(screen.getByText('What would you like to catch?')).toBeTruthy()
    expect(screen.queryByText('How much walking are you up for?')).toBeNull()
    expect(screen.queryByText('Is wading in the river fine?')).toBeNull()
    expect([...screen.getByTestId('wading-pick').querySelectorAll('label')].map(l => l.textContent)).toEqual([
      'Easy access, pleaseFishing close to the car, gentle banks',
      'Some wading and short walks are fine',
      'Happy to wade deeper water and hike to the spot',
    ])
    expect([...screen.getByTestId('species-pick').querySelectorAll('label')].map(l => l.textContent))
      .toEqual(['Brown trout', 'Arctic char', 'Atlantic salmon', 'No preference — whatever’s best that week'])
  })

  it('both skipped → the step still continues; the brief carries neither', async () => {
    openDetails()
    const brief = await send()
    for (const key of ['wading', 'wading_note', 'species', 'species_any', 'fitness', 'wading_ok']) expect(brief).not.toHaveProperty(key)
  })

  it('a level, a note (folded until its link is clicked) and two species → in the brief as picked, in the page order', async () => {
    openDetails()
    fireEvent.click(screen.getByText('Happy to wade deeper water and hike to the spot'))
    expect(screen.queryByLabelText(/Anything your guide should know\? \(e\.g\./)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Anything your guide should know?' }))
    fireEvent.change(screen.getByLabelText(/Anything your guide should know\? \(e\.g\./), { target: { value: 'Fishing with my 10-year-old.' } })
    fireEvent.click(speciesBox('Arctic char'))
    fireEvent.click(speciesBox('Brown trout'))
    const brief = await send()
    expect(brief).toMatchObject({ wading: 'deep', wading_note: 'Fishing with my 10-year-old.', species: ['Brown trout', 'Arctic char'] })
    expect(brief).not.toHaveProperty('species_any')
  })

  it('"No preference" clears the species; a species clears "No preference"', async () => {
    openDetails()
    fireEvent.click(speciesBox('Brown trout'))
    fireEvent.click(speciesBox('Arctic char'))
    fireEvent.click(speciesBox('No preference — whatever’s best that week'))
    expect(speciesBox('Brown trout').checked).toBe(false)
    expect(speciesBox('Arctic char').checked).toBe(false)
    expect(speciesBox('No preference — whatever’s best that week').checked).toBe(true)

    fireEvent.click(speciesBox('Atlantic salmon'))
    expect(speciesBox('No preference — whatever’s best that week').checked).toBe(false)
    expect(speciesBox('Atlantic salmon').checked).toBe(true)

    fireEvent.click(speciesBox('No preference — whatever’s best that week'))
    const brief = await send()
    expect(brief).toMatchObject({ species_any: true })
    expect(brief).not.toHaveProperty('species')
  })

  it('a page with no species does not ask the species question', () => {
    openDetails({ ...PAGE, species: [] })
    expect(screen.getByText('How do you feel about wading and walking?')).toBeTruthy()
    expect(screen.queryByText('What would you like to catch?')).toBeNull()
  })

  it('the texts are the form\'s from /admin; an empty one stays the default', () => {
    openDetails({ ...PAGE, texts: formTexts({ wading_question: 'Wading — how much?', species_any: 'Surprise me', wading_some: '  ' }) })
    expect(screen.getByText('Wading — how much?')).toBeTruthy()
    expect(screen.getByText('Surprise me')).toBeTruthy()
    expect(screen.getByText('Some wading and short walks are fine')).toBeTruthy()
    expect(screen.getByText('What would you like to catch?')).toBeTruthy()
  })
})
