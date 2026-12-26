/**
 * Integration test for testimonials (FA-1.68) against the local Supabase stack.
 * Env is loaded by vitest setupFiles (src/tests/setup.ts), whose fuse aborts on a non-local URL.
 *
 * One file for the reader (`getTestimonial`) and the admin actions, because both need the
 * whole table: "null on an empty table" empties it and `moveTestimonial` renumbers every row.
 * Vitest runs files in parallel, so two files on this table would race. The seed rows are
 * read first and put back afterwards; if a run dies half-way, `supabase db reset` restores them.
 *
 * What it pins down:
 *   getTestimonial — country match first (any of several, for a hub), general fallback, null
 *                    when nothing fits, never an inactive row, and no consent field in what
 *                    it returns (value and type)
 *   actions        — the database rules reach the caller as plain messages (no throw), the
 *                    photo URL must be our bucket's testimonials/ folder (tj D2 a), consent
 *                    time is kept on re-save, move up/down reorders, and a change refreshes
 *                    every public page that shows the banner (FA-1.69 D3 B)
 */
import { vi, describe, it, expect, expectTypeOf, beforeAll, beforeEach, afterAll } from 'vitest'

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag:  vi.fn(),
  unstable_cache: <T,>(fn: T) => fn,
}))
const ADMIN_ID = vi.hoisted(() => '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01')
vi.mock('@fa/db/auth/guards', () => ({
  requireAdmin: vi.fn(async () => ({ userId: ADMIN_ID })),
  requireStaff: vi.fn(async () => ({ userId: ADMIN_ID })),
}))

import { revalidatePath } from 'next/cache'
import { createServiceClient } from '@fa/db/server'
import type { Database } from '@fa/db/database.types'
import { DESTINATION_HUBS } from '@fa/db/shared/destinations'
import { getTestimonial, getTestimonialForAdmin, listTestimonialsForAdmin, type Testimonial } from '@fa/db/testimonials'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { saveTestimonial } from '@fa/db/testimonials-write'
import type { CmsChange } from '@fa/db/shared/cms/change'
import {
  createTestimonial,
  updateTestimonial,
  setTestimonialActive,
  moveTestimonial,
} from '@/actions/testimonials'
import type { TestimonialPayload } from '@fa/db/shared/testimonials'

type Row = Database['public']['Tables']['testimonials']['Row']

const id = (n: number) => `f1680000-0000-4000-8000-${String(n).padStart(12, '0')}`
const svc = createServiceClient()

let seedRows: Row[] = []

async function emptyTable() {
  const { error } = await svc.from('testimonials').delete().not('id', 'is', null)
  if (error != null) throw new Error(error.message)
}

beforeAll(async () => {
  const { data, error } = await svc.from('testimonials').select('*')
  if (error != null) throw new Error(error.message)
  seedRows = data ?? []
  await emptyTable()
})

afterAll(async () => {
  await emptyTable()
  if (seedRows.length > 0) await svc.from('testimonials').insert(seedRows)
})

const consented = new Date('2026-10-01T10:00:00Z').toISOString()

function row(n: number, extra: Partial<Row>): Database['public']['Tables']['testimonials']['Insert'] {
  return {
    id:          id(n),
    quote:       `quote ${n}`,
    author_name: `Author ${n}`,
    source:      'direct',
    consent_note: `internal note ${n}`,
    ...extra,
  }
}

// ─── getTestimonial ──────────────────────────────────────────────────────────

describe('getTestimonial', () => {
  it('returns null on an empty table, for a country and for none', async () => {
    expect(await getTestimonial(['New Zealand'])).toBeNull()
    expect(await getTestimonial([])).toBeNull()
  })

  describe('with rows', () => {
    const NEVER = [id(3), id(4), id(7)]

    beforeAll(async () => {
      const { error } = await svc.from('testimonials').insert([
        row(1, { trip_country: null,          is_active: true,  consent_confirmed_at: consented, sort_order: 3 }),
        row(2, { trip_country: null,          is_active: true,  consent_confirmed_at: consented, sort_order: 1 }),
        row(3, { trip_country: null,          is_active: false, consent_confirmed_at: consented, sort_order: 0 }),
        row(4, { trip_country: 'New Zealand', is_active: false, consent_confirmed_at: null,      sort_order: 0 }),
        row(5, { trip_country: 'New Zealand', is_active: true,  consent_confirmed_at: consented, sort_order: 2,
                 source: 'trustpilot', source_url: 'https://www.trustpilot.com/reviews/abc' }),
        row(6, { trip_country: 'New Zealand', is_active: true,  consent_confirmed_at: consented, sort_order: 4 }),
        row(7, { trip_country: 'Iceland',     is_active: false, consent_confirmed_at: consented, sort_order: 0 }),
      ])
      if (error != null) throw new Error(error.message)
    })
    afterAll(emptyTable)

    it('country match: the first active row of that country by sort_order', async () => {
      const t = await getTestimonial(['New Zealand'])
      expect(t?.id).toBe(id(5))
      expect(t?.source).toBe('trustpilot')
      expect(t?.sourceUrl).toBe('https://www.trustpilot.com/reviews/abc')
    })

    it('several countries (a hub): the first active row of any of them by sort_order', async () => {
      expect((await getTestimonial(['Argentina', 'New Zealand']))?.id).toBe(id(5))
      await svc.from('testimonials').insert(
        row(8, { trip_country: 'Chile', is_active: true, consent_confirmed_at: consented, sort_order: 1 }),
      )
      expect((await getTestimonial(['Argentina', 'Chile', 'New Zealand']))?.id).toBe(id(8))
      expect((await getTestimonial(['Argentina']))?.id).toBe(id(2))   // none of them has a row
      await svc.from('testimonials').delete().eq('id', id(8))
    })

    it('falls back to the first active general row when the country has none active', async () => {
      expect((await getTestimonial(['Iceland']))?.id).toBe(id(2))   // Iceland's only row is inactive
      expect((await getTestimonial(['Norway']))?.id).toBe(id(2))    // no row at all
      expect((await getTestimonial([]))?.id).toBe(id(2))
    })

    it('never returns an inactive row, consented or not', async () => {
      for (const countries of [['New Zealand'], ['Iceland'], ['Norway'], []]) {
        const t = await getTestimonial(countries)
        expect(NEVER).not.toContain(t?.id)
      }
    })

    it('returns null when nothing matches and no general row is active', async () => {
      await svc.from('testimonials').update({ is_active: false }).in('id', [id(1), id(2)])
      expect(await getTestimonial(['Norway'])).toBeNull()
      expect((await getTestimonial(['New Zealand']))?.id).toBe(id(5))
      await svc.from('testimonials').update({ is_active: true }).in('id', [id(1), id(2)])
    })

    it('carries public fields only — no consent field in the value or the type', async () => {
      const t = await getTestimonial(['New Zealand'])
      expect(Object.keys(t ?? {}).sort()).toEqual([
        'authorCountry', 'authorName', 'id', 'photoLayout', 'photoUrl', 'quote', 'rating', 'source', 'sourceUrl', 'tripCountry',
      ])
      expect(JSON.stringify(t)).not.toContain('internal note')

      expectTypeOf<Testimonial>().not.toHaveProperty('consent_note')
      expectTypeOf<Testimonial>().not.toHaveProperty('consentNote')
      expectTypeOf<Testimonial>().not.toHaveProperty('consentConfirmedAt')
    })
  })
})

// ─── Admin actions ───────────────────────────────────────────────────────────

describe('admin actions', () => {
  const photoPrefix = new URL(
    '/storage/v1/object/public/guide-photos/testimonials/',
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  ).href

  const base: TestimonialPayload = {
    quote:             'A good week.',
    author_name:       'Action Test',
    author_country:    'PL',
    trip_country:      null,
    rating:            5,
    photo_url:         null,
    photo_layout:      'horizontal',
    source:            'direct',
    source_url:        null,
    consent_confirmed: true,
    consent_note:      'by e-mail',
    is_active:         true,
  }

  async function rowsByName(name: string) {
    const { data } = await svc.from('testimonials').select('*').eq('author_name', name)
    return data ?? []
  }

  afterAll(emptyTable)

  it('Trustpilot without a link: the database refuses, the form gets a sentence', async () => {
    const result = await createTestimonial({ ...base, author_name: 'TP no link', source: 'trustpilot', source_url: null })
    expect(result).toEqual({
      success: false,
      error: 'A Trustpilot review needs its link on trustpilot.com (https://…trustpilot.com/…).',
    })
    expect(await rowsByName('TP no link')).toHaveLength(0)
  })

  it('Trustpilot link on another host is refused by the database rule', async () => {
    const result = await createTestimonial({
      ...base, author_name: 'TP evil', source: 'trustpilot', source_url: 'https://trustpilot.com.evil.example/x',
    })
    expect(result.success).toBe(false)
    expect(await rowsByName('TP evil')).toHaveLength(0)
  })

  it('active without consent: the database refuses, the form gets a sentence', async () => {
    const result = await createTestimonial({ ...base, author_name: 'No consent', consent_confirmed: false, is_active: true })
    expect(result).toEqual({
      success: false,
      error: 'A review cannot be shown without the client’s consent. Tick the consent box first.',
    })
    expect(await rowsByName('No consent')).toHaveLength(0)
  })

  it.each([
    ['javascript: scheme',        'javascript:alert(1)'],
    ['another host',              'https://evil.example/storage/v1/object/public/guide-photos/testimonials/x.jpg'],
    ['our bucket, other folder',  `${photoPrefix.replace('testimonials/', '')}abc/x.jpg`],
    ['path escaping the folder',  `${photoPrefix}../x.jpg`],
    ['the folder itself',         photoPrefix],
  ])('photo_url refused: %s', async (_label, photoUrl) => {
    const result = await createTestimonial({ ...base, author_name: 'Bad photo', photo_url: photoUrl })
    expect(result).toEqual({ success: false, error: 'The photo must be uploaded with the photo field' })
  })

  it('source_url with a javascript: scheme is refused before the database', async () => {
    const result = await createTestimonial({ ...base, author_name: 'Bad link', source: 'trustpilot', source_url: 'javascript:alert(1)' })
    expect(result).toEqual({ success: false, error: 'The link must be a full https:// address' })
  })

  it('creates a valid one with a photo from our folder, appended at the end', async () => {
    const photoUrl = `${photoPrefix}0b1c2d3e.jpg`
    expect((await createTestimonial({ ...base, author_name: 'Good one', photo_url: photoUrl })).success).toBe(true)
    expect((await createTestimonial({ ...base, author_name: 'Second one', trip_country: 'Iceland' })).success).toBe(true)

    const [good] = await rowsByName('Good one')
    const [second] = await rowsByName('Second one')
    expect(good?.photo_url).toBe(photoUrl)
    expect(good?.consent_confirmed_at).not.toBeNull()
    expect(second?.sort_order).toBeGreaterThan(good?.sort_order ?? Infinity)
  })

  /**
   * FA-1.71 — the layout is the admin's choice and it round-trips. A row with no photo always
   * stores `horizontal`: a stale `vertical` would come back the next time a photo is uploaded.
   */
  it('photo_layout: vertical is stored and read back; without a photo it falls back to horizontal', async () => {
    const photoUrl = `${photoPrefix}vertical-case.jpg`
    expect((await createTestimonial({
      ...base, author_name: 'Vertical one', photo_url: photoUrl, photo_layout: 'vertical', trip_country: 'Norway',
    })).success).toBe(true)
    expect((await createTestimonial({
      ...base, author_name: 'No photo one', photo_url: null, photo_layout: 'vertical',
    })).success).toBe(true)

    const [vertical] = await rowsByName('Vertical one')
    const [noPhoto]  = await rowsByName('No photo one')
    expect(vertical?.photo_layout).toBe('vertical')
    expect(noPhoto?.photo_layout).toBe('horizontal')

    // What the page is handed, not just what the column holds.
    const shown = await getTestimonial(['Norway'])
    expect(shown?.authorName).toBe('Vertical one')
    expect(shown?.photoLayout).toBe('vertical')

    // And back again, through the form's own path.
    if (vertical == null) throw new Error('row missing')
    expect((await updateTestimonial(vertical.id, {
      ...base, author_name: 'Vertical one', photo_url: photoUrl, photo_layout: 'horizontal', trip_country: 'Norway',
    })).success).toBe(true)
    expect((await rowsByName('Vertical one'))[0]?.photo_layout).toBe('horizontal')

    // The tests after this one assert the whole list in order — leave the table as it was.
    await svc.from('testimonials').delete().in('author_name', ['Vertical one', 'No photo one'])
  })

  it('photo_layout: a value outside the two is refused before the database', async () => {
    const result = await createTestimonial({
      ...base,
      author_name: 'Bad layout',
      photo_url: `${photoPrefix}x.jpg`,
      // The form can only send two values; a different caller is stopped here.
      photo_layout: 'diagonal' as unknown as 'horizontal',
    })
    expect(result.success).toBe(false)
    expect(await rowsByName('Bad layout')).toHaveLength(0)
  })

  it('keeps the original consent time on re-save; unticking it on an active row is refused', async () => {
    const [good] = await rowsByName('Good one')
    if (good == null) throw new Error('row missing')

    expect((await updateTestimonial(good.id, { ...base, author_name: 'Good one', quote: 'Edited.' })).success).toBe(true)
    const [after] = await rowsByName('Good one')
    expect(after?.quote).toBe('Edited.')
    expect(after?.consent_confirmed_at).toBe(good.consent_confirmed_at)

    const result = await updateTestimonial(good.id, { ...base, author_name: 'Good one', consent_confirmed: false })
    expect(result).toEqual({
      success: false,
      error: 'A review cannot be shown without the client’s consent. Tick the consent box first.',
    })
  })

  it('toggle: activating a row without consent returns the message, not a throw', async () => {
    expect((await createTestimonial({ ...base, author_name: 'Draft', consent_confirmed: false, is_active: false })).success).toBe(true)
    const [draft] = await rowsByName('Draft')
    if (draft == null) throw new Error('row missing')

    await expect(setTestimonialActive(draft.id, true)).resolves.toEqual({
      success: false,
      error: 'A review cannot be shown without the client’s consent. Tick the consent box first.',
    })
    expect((await setTestimonialActive(id(999), true))).toEqual({ success: false, error: 'Review not found' })
  })

  it('move up / down reorders and renumbers 0…n-1', async () => {
    const names = async () => (await listTestimonialsForAdmin()).map(r => r.authorName)
    expect(await names()).toEqual(['Good one', 'Second one', 'Draft'])

    const [draft] = await rowsByName('Draft')
    if (draft == null) throw new Error('row missing')

    expect((await moveTestimonial(draft.id, 'up')).success).toBe(true)
    expect(await names()).toEqual(['Good one', 'Draft', 'Second one'])
    expect((await listTestimonialsForAdmin()).map(r => r.sortOrder)).toEqual([0, 1, 2])

    expect((await moveTestimonial(draft.id, 'down')).success).toBe(true)
    expect(await names()).toEqual(['Good one', 'Second one', 'Draft'])

    // Already last: nothing to do, still a success.
    expect((await moveTestimonial(draft.id, 'down')).success).toBe(true)
    expect(await names()).toEqual(['Good one', 'Second one', 'Draft'])
  })

  it('a change reaches the public pages at once: home, every hub, every offer page (tj FA-1.69 D3 B)', async () => {
    const [good] = await rowsByName('Good one')
    if (good == null) throw new Error('row missing')
    const calls = () => vi.mocked(revalidatePath).mock.calls

    vi.mocked(revalidatePath).mockClear()
    expect((await setTestimonialActive(id(999), false)).success).toBe(false)
    expect(calls()).toEqual([])   // nothing changed, nothing refreshed

    expect((await setTestimonialActive(good.id, false)).success).toBe(true)
    expect(calls()).toEqual(expect.arrayContaining([
      ['/admin/testimonials'],
      ['/'],
      ...DESTINATION_HUBS.map(hub => [`/${hub.slug}`]),
      ['/experiences/[slug]', 'page'],
    ]))
    await setTestimonialActive(good.id, true)
  })
})

// ─── What the new panel sends (FA-A.39): the same write, without the old form's note and layout ──────

describe('a review saved in the new panel', () => {
  const PHOTOS = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/guide-photos/testimonials/`
  const photo = (n: number, shape: 'tall' | 'wide') => `${PHOTOS}${id(n)}-${shape}.jpg`
  const changes: CmsChange[] = []
  const panel = { userId: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03', changed: async (change: CmsChange) => { changes.push(change) } }
  const review = {
    quote: 'A week to remember.', author_name: 'Anna', author_country: 'PL', trip_country: 'Sweden', rating: 5, photo_url: null as string | null,
    source: 'direct', source_url: null, consent_confirmed: true, is_active: true, inquiry_id: null as string | null,
  }
  const only = async () => (await svc.from('testimonials').select('*').single()).data!
  const auditOf = async (recordId: string) => (await svc.from('audit_log').select('operation, changed_by, old_data, new_data')
    .eq('table_name', 'testimonials').eq('record_id', recordId)).data ?? []

  beforeEach(async () => { await emptyTable(); changes.length = 0 })
  afterAll(emptyTable)

  it('a portrait photo stands beside the quote, a landscape one above it; the next photo decides again', async () => {
    expect(await saveTestimonial(panel, null, { ...review, photo_url: photo(1, 'tall') })).toEqual({ success: true })
    const { id: saved, photo_layout } = await only()
    expect(photo_layout).toBe('vertical')
    await saveTestimonial(panel, saved, { ...review, photo_url: photo(2, 'wide') })
    expect((await only()).photo_layout).toBe('horizontal')
    await saveTestimonial(panel, saved, { ...review, photo_url: null })
    expect((await only()).photo_layout).toBe('horizontal')
  })

  it('an old review edited without a new photo keeps its layout, its consent time and its note', async () => {
    const old = { photo_url: `${PHOTOS}old.jpg`, photo_layout: 'vertical', consent_note: 'by phone', consent_confirmed_at: consented }
    await svc.from('testimonials').insert(row(1, { ...old, is_active: true }))
    expect(await saveTestimonial(panel, id(1), { ...review, photo_url: old.photo_url, quote: 'Edited.' })).toEqual({ success: true })
    const after = await only()
    expect({ ...after, consent_confirmed_at: new Date(after.consent_confirmed_at!).toISOString() }).toMatchObject({ ...old, quote: 'Edited.' })
  })

  it('RED: a file nobody has opened is refused', async () => {
    expect((await saveTestimonial(panel, null, { ...review, photo_url: `${PHOTOS}upload/${id(1)}.jpg` })).success).toBe(false)
    expect(changes).toEqual([])
  })

  it('the client: linked, never public, and gone from the review when the inquiry is deleted; the old panel leaves it alone', async () => {
    const made = await createTestInquiries([{ row: { angler_name: 'Anna Secretsurname' } }])
    expect(await saveTestimonial(panel, null, { ...review, inquiry_id: made.ids[0] })).toEqual({ success: true })
    const { id: saved } = await only()
    expect((await getTestimonialForAdmin(saved))?.client).toEqual({ id: made.ids[0], name: 'Anna Secretsurname' })

    const shown = JSON.stringify(await getTestimonial(['Sweden']))
    expect(shown).toContain('A week to remember.')
    for (const secret of [made.ids[0], 'Secretsurname', 'inquiry', 'client', 'consent']) expect(shown).not.toContain(secret)

    const { inquiry_id: _link, ...fromOldPanel } = { ...review, source: 'direct' as const, photo_layout: 'horizontal' as const, consent_note: null }
    expect(await updateTestimonial(saved, { ...fromOldPanel, quote: 'Edited in the old panel.' })).toEqual({ success: true })
    expect((await only()).inquiry_id).toBe(made.ids[0])

    await made.remove()
    expect(await getTestimonialForAdmin(saved)).toMatchObject({ quote: 'Edited in the old panel.', client: null })
  })

  it('RED: a client who is not there is refused with a sentence', async () => {
    expect(await saveTestimonial(panel, null, { ...review, inquiry_id: id(999) }))
      .toEqual({ success: false, error: 'This client is not here any more. Choose another one, or save without a client.' })
  })

  it('every change leaves a row with who made it, and refreshes the site; moving one records both that moved', async () => {
    await saveTestimonial(panel, null, review)
    const { id: first } = await only()
    await saveTestimonial(panel, first, { ...review, quote: 'Edited.' })
    await setTestimonialActive(first, false)
    const audit = await auditOf(first)
    expect(audit).toHaveLength(3)
    // In any order: the clock of the shared PC steps back.
    expect(audit).toEqual(expect.arrayContaining([
      { operation: 'INSERT', changed_by: panel.userId, old_data: null, new_data: expect.objectContaining({ quote: 'A week to remember.' }) },
      { operation: 'UPDATE', changed_by: panel.userId, old_data: { quote: 'A week to remember.' }, new_data: { quote: 'Edited.' } },
      { operation: 'UPDATE', changed_by: ADMIN_ID, old_data: { is_active: true }, new_data: { is_active: false } },
    ]))
    expect(changes).toEqual([{ type: 'testimonials' }, { type: 'testimonials' }])

    await saveTestimonial(panel, null, { ...review, author_name: 'Second' })
    const second = (await rowsOf('Second'))[0].id
    await moveTestimonial(second, 'up')
    expect(await auditOf(second)).toContainEqual({ operation: 'UPDATE', changed_by: ADMIN_ID, old_data: { sort_order: 1 }, new_data: { sort_order: 0 } })
    expect(await auditOf(first)).toContainEqual({ operation: 'UPDATE', changed_by: ADMIN_ID, old_data: { sort_order: 0 }, new_data: { sort_order: 1 } })
    await svc.from('audit_log').delete().in('record_id', [first, second])
  })
  const rowsOf = async (name: string) => (await svc.from('testimonials').select('id').eq('author_name', name)).data ?? []
})

