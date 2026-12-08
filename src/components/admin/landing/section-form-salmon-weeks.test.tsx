// @vitest-environment jsdom
/**
 * FA-7.06 / design pass 8 (tj 2026-12-08): the weeks are no longer drawn on the page and are hidden in
 * the panel (`'x-widget': 'hidden'`), but nothing is deleted — the stored weeks go back unchanged on
 * every save. Driven through the real generated form of `salmon_weeks`. Red: with the weeks field
 * shown again, its list is in the form; with the hidden field dropped on save, the weeks are lost.
 */
import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest'
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react'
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
  it('the weeks are not in the form, and a save sends the stored weeks back unchanged', async () => {
    const stored = [{ label: '1–7 Jul', price_from_cents: 120000, currency: 'EUR' }]
    render(
      <LandingEditorProvider pageId={PAGE} supabaseUrl="http://127.0.0.1:54421" library={[]} refOptions={{ guides: [], offers: [] }}>
        <LandingSectionForm
          pageId={PAGE}
          sectionId={SECTION}
          type="salmon_weeks"
          schema={sectionFormSchema('salmon_weeks') as JsonSchema}
          initial={{
            background: 'cream', visible: true,
            content: { eyebrow: null, heading: 'The salmon season', subtitle: null, body: null, photos: [], items: [{ species: [], weeks: stored }] } as never,
          }}
        />
      </LandingEditorProvider>,
    )
    expect(screen.queryByTestId('list-content.items.0.weeks')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Save section' }))

    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1))
    const sent = h.save.mock.calls[0]![2] as { content: { items: { weeks: unknown[] }[] } }
    expect(sent.content.items[0]!.weeks).toEqual([expect.objectContaining({ label: '1–7 Jul', price_from_cents: 120000, currency: 'EUR' })])
  })
})
