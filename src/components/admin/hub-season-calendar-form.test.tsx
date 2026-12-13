// @vitest-environment jsdom
/**
 * The panel side of the hub season calendar (tj 2026-12-13):
 *   - a `where_when` section's editor says the calendar is shared by the hub and links to its editor;
 *     its form has no months / species fields any more (they would be ignored);
 *   - another section type shows no such note;
 *   - the hub's form is generated from the calendar schema and saves through saveHubSeasonCalendar
 *     with the hub's slug and the edited content.
 */
import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest'
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { LandingPage } from '@/lib/landing/page'
import { hubSeasonCalendarFormSchema } from '@/lib/landing/section-types'

const h = vi.hoisted(() => ({ saveCalendar: vi.fn(), refresh: vi.fn() }))

vi.mock('@/actions/hub-season-calendar', () => ({ saveHubSeasonCalendar: h.saveCalendar }))
vi.mock('@/actions/landing', () => ({ saveLandingSection: vi.fn(), requestLandingUploadUrl: vi.fn(), requestHubCalendarUploadUrl: vi.fn() }))
vi.mock('@/actions/storage-picker', () => ({ copyStoragePhoto: vi.fn(), copyStoragePhotoToHub: vi.fn(), listPickerBuckets: vi.fn(), listStorageFolder: vi.fn() }))
vi.mock('@/lib/supabase/landing-upload', () => ({ uploadLandingPhoto: vi.fn() }))
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54421' } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: h.refresh }) }))
vi.mock('next/image', () => ({ default: ({ alt }: { alt: string }) => <span data-testid="img" aria-label={alt} /> }))

import { SectionEditorPage } from './landing/section-editor-page'
import { HubSeasonCalendarForm } from './hub-season-calendar-form'

afterEach(cleanup)
beforeEach(() => { h.saveCalendar.mockReset(); h.refresh.mockReset() })

const PAGE: LandingPage = {
  id: '11111111-1111-4111-8111-111111111111', hubSlug: 'iceland', slug: 'day-trips', metaTitle: 'T', metaDescription: 'D',
  h1: 'Day trips', heroDescription: null, heroGallery: [], cta: null, visible: true, updatedAt: '2026-12-13T00:00:00Z',
  sections: [], refs: { guides: {}, offers: {}, testimonial: null, waters: [] },
}

function editor(type: string, items: unknown[]) {
  return render(
    <SectionEditorPage
      page={PAGE}
      sectionId="22222222-2222-4222-8222-222222222222"
      type={type}
      initial={{ background: 'cream', visible: true, content: { eyebrow: null, heading: 'Where it is, and when', subtitle: null, body: null, photos: [], items: items as never, form_texts: {} } }}
    />,
  )
}

describe('the where_when section editor', () => {
  it('says the calendar is shared by the hub and links to the hub’s calendar editor', () => {
    editor('where_when', [{ info: [], initial_month: 7 }])
    const note = screen.getByTestId('where-when-hub-calendar')
    expect(note.textContent).toMatch(/shared by the whole hub \/iceland/)
    expect(within(note).getByRole('link').getAttribute('href')).toBe('/admin/hubs/iceland#season-calendar')
  })

  it('its form has the info cards and the opening month, and no months / species fields', () => {
    editor('where_when', [{ info: [], initial_month: 7 }])
    const form = screen.getByTestId('landing-section-form')
    expect(within(form).queryByText('Info cards')).not.toBeNull()
    expect(within(form).queryByText('Month picked when the page opens')).not.toBeNull()
    expect(within(form).queryByText('Months to pick from')).toBeNull()
    expect(within(form).queryByText('Species tiles')).toBeNull()
  })

  it('another section type has no hub-calendar note', () => {
    editor('faq', [{ question: 'Q?', answer: 'A.' }])
    expect(screen.queryByTestId('where-when-hub-calendar')).toBeNull()
  })
})

describe('the hub’s season calendar form', () => {
  const initial = {
    months: [{ month: 7, note: 'Peak', link_label: null, link_href: null }],
    species: [{ name: 'Atlantic salmon', photo: null, best_months: [7], good_months: [6], notes: [] }],
  }

  it('draws the calendar’s fields, names the pages that show it, and saves with the hub’s slug', async () => {
    h.saveCalendar.mockResolvedValue({ success: true, changed: true })
    render(
      <HubSeasonCalendarForm hubSlug="iceland" supabaseUrl="http://127.0.0.1:54421" schema={hubSeasonCalendarFormSchema() as never}
        initial={initial as never} library={[]} pages={['/iceland/day-trips', '/iceland/multi-day', '/iceland/trips']} />,
    )
    const form = screen.getByTestId('hub-season-calendar-form')
    expect(within(form).getByText('Months to pick from')).toBeTruthy()
    expect(within(form).getByText('Species tiles')).toBeTruthy()
    expect(form.textContent).toContain('/iceland/day-trips')
    fireEvent.click(within(form).getByRole('button', { name: 'Save calendar' }))
    await waitFor(() => expect(h.saveCalendar).toHaveBeenCalledTimes(1))
    expect(h.saveCalendar.mock.calls[0]![0]).toBe('iceland')
    expect(h.saveCalendar.mock.calls[0]![1]).toMatchObject({ months: [{ month: 7, note: 'Peak' }], species: [{ name: 'Atlantic salmon' }] })
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Every page of the hub/))
  })

  it('a refusal shows the field messages', async () => {
    h.saveCalendar.mockResolvedValue({ success: false, error: 'Some fields need fixing.', fieldErrors: { 'content.months.0.month': 'A month is 1–12' } })
    render(
      <HubSeasonCalendarForm hubSlug="iceland" supabaseUrl="http://127.0.0.1:54421" schema={hubSeasonCalendarFormSchema() as never}
        initial={initial as never} library={[]} pages={[]} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save calendar' }))
    await waitFor(() => expect(screen.getByTestId('calendar-form-error').textContent).toMatch(/months\.0\.month.*A month is 1–12/))
  })
})
