// @vitest-environment jsdom
/**
 * FA-7.02 — the section form generated from a type's schema. The production registry has
 * `rich_text` only, which takes no items, so the item list is driven by a test-only type
 * (tj, 2026-12-06, option A): cards with a title, an optional price and a photo each. Its JSON Schema
 * is produced by the same `z.toJSONSchema` call `sectionFormSchema` makes.
 *
 * Pinned: every field the schema has is drawn (and `maxItems: 0` lists are not); items can be added,
 * moved and removed and the save sends them in that order; an entry starts with an empty photo; the
 * server's field-level messages show under the field they name; rich_text renders from the real
 * registry with its Markdown box and no photo / item fields.
 *
 * FA-7.04 — real item types: an entry is named by its first text field in the schema's order (the
 * stored jsonb sorts keys by length, so "meta" came before "title"); a guide / offer field is a list
 * of the active ones (D8), and a stored id the list no longer holds stays visible as "(not active)".
 */
import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest'
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { z } from 'zod'
import { landingPhotoInputSchema } from '@fa/db/shared/landing/photo'
import { sectionFormSchema } from '@fa/db/shared/landing/section-types'

const h = vi.hoisted(() => ({ save: vi.fn(), push: vi.fn(), refresh: vi.fn() }))

vi.mock('@/actions/landing', () => ({ saveLandingSection: h.save, requestLandingUploadUrl: vi.fn() }))
vi.mock('@fa/db/landing-upload', () => ({ uploadLandingPhoto: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: h.push, replace: vi.fn(), refresh: h.refresh }) }))
// next/image needs the app's image config; a plain element is enough for a form test.
vi.mock('next/image', () => ({ default: ({ alt }: { alt: string }) => <span data-testid="img" aria-label={alt} /> }))

import { LandingSectionForm } from './section-form'
import { LandingEditorProvider } from './editor-context'
import type { JsonSchema } from './schema-fields'

const cardsSchema = z.toJSONSchema(z.object({
  eyebrow: z.string().max(60).nullable(),
  heading: z.string().max(160).nullable().meta({ title: 'Heading (H2)' }),
  subtitle: z.string().nullable(),
  body: z.string().nullable(),
  photos: z.array(z.unknown()).max(0),
  items: z.array(z.object({
    title: z.string().min(1).meta({ title: 'Card title' }),
    price: z.number().int().nullable().meta({ title: 'Price from (EUR)' }),
    photo: landingPhotoInputSchema,
  })).max(3).meta({ title: 'Cards' }),
}), { io: 'input', unrepresentable: 'any' }) as JsonSchema

const card = (title: string, price: number | null = null) => ({ title, price, photo: { path: `iceland/x/${title}.jpg`, alt: `${title} alt`, focus: '50% 50%' } })

const REF_OPTIONS = {
  guides: [{ id: '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03', label: 'Jon (Reykjavik)' }],
  offers: [{ id: 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202', label: 'Iceland: Seed Salmon Week — Jon' }],
}

function renderForm(schema: JsonSchema, content: Record<string, unknown>, type = 'fa702_cards') {
  return render(
    <LandingEditorProvider pageId="11111111-1111-4111-8111-111111111111" supabaseUrl="http://127.0.0.1:54421" library={[]} refOptions={REF_OPTIONS}>
      <LandingSectionForm
        pageId="11111111-1111-4111-8111-111111111111"
        sectionId="22222222-2222-4222-8222-222222222222"
        type={type}
        schema={schema}
        initial={{ background: 'cream', visible: true, content: content as never }}
      />
    </LandingEditorProvider>,
  )
}

const sentContent = () => (h.save.mock.calls.at(-1)![2] as { content: { items: { title: string }[] } }).content

beforeEach(() => {
  h.save.mockReset()
  h.save.mockResolvedValue({ success: true, changed: true, sectionId: '22222222-2222-4222-8222-222222222222' })
})
afterEach(cleanup)

describe('generated item list (test-only type with items + a photo per item)', () => {
  const base = { eyebrow: null, heading: 'Pick your day', subtitle: null, body: null, photos: [], items: [card('Classic', 450), card('Big fish'), card('Premium')] }

  it('draws one entry per item with its fields, and no field for a maxItems: 0 list', () => {
    renderForm(cardsSchema, base)
    const list = screen.getByTestId('list-content.items')
    expect(within(list).getAllByRole('listitem')).toHaveLength(3)
    expect(within(list).getAllByLabelText(/^Card title/)).toHaveLength(3)
    expect(within(list).getAllByLabelText('Price from (EUR)')[0]).toHaveProperty('value', '450')
    expect(within(list).getAllByLabelText(/^Alt text/)[1]).toHaveProperty('value', 'Big fish alt')
    expect(screen.queryByTestId('list-content.photos')).toBeNull()
    expect(screen.getByText('3 / 3')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Add item' }) as HTMLButtonElement).disabled).toBe(true)   // maxItems 3
  })

  it('move down, remove, add — the save sends the items in the new order, the new one with an empty photo', async () => {
    renderForm(cardsSchema, base)
    fireEvent.click(screen.getByRole('button', { name: 'Move Cards 1 down' }))   // Big fish, Classic, Premium
    fireEvent.click(screen.getByRole('button', { name: 'Remove Cards 3' }))      // Big fish, Classic
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))            // + empty
    const titles = screen.getAllByLabelText(/^Card title/)
    fireEvent.change(titles[2]!, { target: { value: 'Night session' } })
    fireEvent.change(screen.getAllByLabelText('Price from (EUR)')[2]!, { target: { value: '300' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save section' }))

    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1))
    const items = sentContent().items
    expect(items.map(i => i.title)).toEqual(['Big fish', 'Classic', 'Night session'])
    expect(items[2]).toEqual({ title: 'Night session', price: 300, photo: null })
    expect(items[1]).toEqual(card('Classic', 450))
  })

  it('move up is off for the first entry and move down for the last', () => {
    renderForm(cardsSchema, base)
    expect((screen.getByRole('button', { name: 'Move Cards 1 up' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Move Cards 3 down' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('a field-level message from the server shows under the field it names', async () => {
    h.save.mockResolvedValue({
      success: false,
      error: 'Some fields need fixing.',
      fieldErrors: { 'content.items.1.title': 'Each card needs a title', 'content.items.0.photo.alt': 'Describe the photo (alt text) — it is required' },
    })
    renderForm(cardsSchema, base)
    fireEvent.click(screen.getByRole('button', { name: 'Save section' }))
    await screen.findByText('Some fields need fixing.')

    const entries = screen.getAllByTestId(/^entry-content\.items\.\d$/)
    expect(within(entries[1]!).getAllByText('Each card needs a title').length).toBeGreaterThan(0)
    expect(within(entries[0]!).getAllByText('Describe the photo (alt text) — it is required').length).toBeGreaterThan(0)
    expect(within(entries[2]!).queryByText(/needs a title|alt text\) — it is required/)).toBeNull()
  })
})

describe('rich_text from the real registry', () => {
  it('draws eyebrow, heading, subtitle, a Markdown text box and a photo list (design pass 10) — no item fields', async () => {
    const schema = sectionFormSchema('rich_text') as JsonSchema
    renderForm(schema, { eyebrow: null, heading: 'Hello', subtitle: null, body: 'Some **text**', photos: [], items: [] }, 'rich_text')
    expect(screen.getByLabelText('Eyebrow')).toBeTruthy()
    expect(screen.getByLabelText('Heading (H2)')).toHaveProperty('value', 'Hello')
    expect(screen.getByLabelText(/^Text/).tagName).toBe('TEXTAREA')
    expect(screen.queryByTestId('list-content.items')).toBeNull()
    expect(screen.getByTestId('list-content.photos')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Eyebrow'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save section' }))
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1))
    expect(h.save.mock.calls[0]![2]).toMatchObject({ type: 'rich_text', content: { eyebrow: null, heading: 'Hello', body: 'Some **text**' } })
  })
})

describe('real item types (FA-7.04)', () => {
  // The order Postgres hands a jsonb object back in: keys sorted by length, so "meta" before "title".
  const storedCard = (title: string, offerId: string | null) => ({
    meta: '1 day · hotel pickup', tags: [], text: null, photo: null, title, species: null, currency: 'USD',
    cta_label: 'Check dates', link_href: null, offer_id: offerId, price_unit: '/ 2 anglers', price_from_cents: null,
  })

  it('names each entry by its title, not by the field jsonb happens to store first', () => {
    renderForm(sectionFormSchema('trip_cards') as JsonSchema, {
      eyebrow: null, heading: 'What kind of day?', subtitle: null, body: null, photos: [],
      items: [storedCard('Classic', null), storedCard('Big fish', null)],
    }, 'trip_cards')
    const list = screen.getByTestId('list-content.items')
    expect(within(list).getByText('1. Classic')).toBeTruthy()
    expect(within(list).getByText('2. Big fish')).toBeTruthy()
    expect(within(list).queryByText(/1 day · hotel pickup$/, { selector: 'p, span, h3, div' })).toBeNull()
  })

  it('an offer field lists the active offers; a stored id no longer among them shows as "(not active)"', () => {
    const gone = 'e3e3e3e3-e3e3-4e3e-8e3e-e3e3e3e3e303'
    renderForm(sectionFormSchema('inquiry_form') as JsonSchema, {
      eyebrow: null, heading: 'Send your inquiry', subtitle: null, body: null, photos: [],
      items: [{ label: 'Classic', offer_id: 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202' }, { label: 'Draft', offer_id: gone }],
    }, 'inquiry_form')
    const selects = within(screen.getByTestId('list-content.items')).getAllByRole('combobox') as HTMLSelectElement[]
    expect(selects.map(s => s.value)).toEqual(['e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e202', gone])
    expect([...selects[0]!.options].map(o => o.text)).toEqual(['— none —', 'Iceland: Seed Salmon Week — Jon'])
    expect(selects[1]!.selectedOptions[0]!.text).toBe(`(not active) ${gone}`)
  })
})

// FA-7.08 (tj 2026-12-08): a plan added in the panel starts in EUR. Appended last.
describe('sample_plans — a new plan (FA-7.08)', () => {
  it('"Add item" in the plans list starts the plan in EUR, and the save sends EUR', async () => {
    renderForm(sectionFormSchema('sample_plans') as JsonSchema, {
      eyebrow: null, heading: 'Trips from this season', subtitle: null, body: null, photos: [],
      items: [{ all_label: 'All plans', filters: [], plans: [] }],
    }, 'sample_plans')
    const plans = screen.getByTestId('list-content.items.0.plans')
    fireEvent.click(within(plans).getAllByRole('button', { name: 'Add item' }).at(-1)!)
    const currency = within(screen.getByTestId('entry-content.items.0.plans.0')).getByLabelText('Currency') as HTMLSelectElement
    expect(currency.value).toBe('EUR')

    fireEvent.change(within(screen.getByTestId('entry-content.items.0.plans.0')).getByLabelText(/^Title/), { target: { value: 'A lodge week' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save section' }))
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1))
    const sent = (h.save.mock.calls.at(-1)![2] as { content: { items: { plans: { title: string; currency: string }[] }[] } }).content
    expect(sent.items[0]!.plans[0]).toMatchObject({ title: 'A lodge week', currency: 'EUR' })
  })
})
