// @vitest-environment jsdom
/**
 * FA-7.06 — a week added in the panel starts in EUR (tj 2026-12-08: decision 3 applies to the page,
 * not only to the migration). Driven through the real generated form of `salmon_weeks`: "Add item"
 * under Weeks, fill the label, save — the week the save sends carries currency EUR. Red: with the
 * shared `currencyField` (default USD) back on the weeks, the new week goes out in USD.
 */
import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest'
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { sectionFormSchema } from '@/lib/landing/section-types'

const h = vi.hoisted(() => ({ save: vi.fn() }))

vi.mock('@/actions/landing', () => ({ saveLandingSection: h.save, requestLandingUploadUrl: vi.fn() }))
vi.mock('@/lib/supabase/landing-upload', () => ({ uploadLandingPhoto: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }))
vi.mock('next/image', () => ({ default: ({ alt }: { alt: string }) => <span data-testid="img" aria-label={alt} /> }))

import { LandingSectionForm } from './section-form'
import { LandingEditorProvider } from './editor-context'
import type { JsonSchema } from './schema-fields'

const PAGE = '11111111-1111-4111-8111-111111111111'
const SECTION = '22222222-2222-4222-8222-222222222222'

beforeEach(() => {
  h.save.mockReset()
  h.save.mockResolvedValue({ success: true, changed: true, sectionId: SECTION })
})
afterEach(cleanup)

describe('salmon_weeks in the panel', () => {
  it('red: a week added with "Add item" is saved in EUR, not the shared USD default', async () => {
    render(
      <LandingEditorProvider pageId={PAGE} supabaseUrl="http://127.0.0.1:54421" library={[]} refOptions={{ guides: [], offers: [] }}>
        <LandingSectionForm
          pageId={PAGE}
          sectionId={SECTION}
          type="salmon_weeks"
          schema={sectionFormSchema('salmon_weeks') as JsonSchema}
          initial={{
            background: 'cream', visible: true,
            content: { eyebrow: null, heading: 'The salmon season', subtitle: null, body: null, photos: [], items: [{ species: [], weeks: [] }] } as never,
          }}
        />
      </LandingEditorProvider>,
    )
    const weeks = screen.getByTestId('list-content.items.0.weeks')
    fireEvent.click(within(weeks.parentElement as HTMLElement).getAllByRole('button', { name: 'Add item' }).at(-1)!)
    fireEvent.change(screen.getByLabelText(/^Week/), { target: { value: '1–7 Jul' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save section' }))

    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1))
    const sent = h.save.mock.calls[0]![2] as { content: { items: { weeks: { label: string; currency: string }[] }[] } }
    expect(sent.content.items[0]!.weeks).toEqual([expect.objectContaining({ label: '1–7 Jul', currency: 'EUR' })])
  })
})
