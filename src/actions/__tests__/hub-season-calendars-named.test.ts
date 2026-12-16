/**
 * FA-7.12 — several named season calendars per hub, against the local stack. The test owns the hub
 * `patagonia`'s calendars and its pages patagonia/fa712-p1, -p2, -p3 (each with a where_when section)
 * and removes them, with their audit rows, afterwards.
 *
 * Proven through the public read (`getLandingPage`, the anon key — what the page renders):
 *   - two pages of one hub with different calendars show different months and species; a page with
 *     no choice shows the hub's default; switching the default changes exactly the pages with no choice.
 * Red proofs (tj 2026-12-16): unsetting the default · deleting the default · deleting the hub's only
 * calendar · deleting a calendar a page chose (pages named) · a page picking another hub's calendar ·
 * a non-admin on every new action · (tj review) an empty calendar made the default, picked by a page, or
 * saved over a calendar pages draw. The default switch is one statement: twenty switches both ways
 * keep exactly one default, and a switch whose statement fails (rows sent in the wrong order — a real
 * database error, not a mock) leaves the old default standing.
 */
import { vi, describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'

const h = vi.hoisted(() => ({ as: 'admin' as 'admin' | 'angler' | 'anon', reverseUpsert: false }))

vi.mock('next/cache', () => ({ updateTag: vi.fn(), revalidateTag: vi.fn(), revalidatePath: vi.fn(), unstable_cache: <T,>(fn: T) => fn }))

const ACCOUNTS = {
  admin: { email: 'admin@seed.test', password: 'seed-admin-password-2026' },
  angler: { email: 'angler@seed.test', password: 'seed-angler-password-2026' },
} as const
const signedIn: Partial<Record<'admin' | 'angler', SupabaseClient<Database>>> = {}
async function sessionClient(who: 'admin' | 'angler' | 'anon'): Promise<SupabaseClient<Database>> {
  const client = createSupabase<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  if (who === 'anon') return client
  const cached = signedIn[who]
  if (cached != null) return cached
  const { error } = await client.auth.signInWithPassword(ACCOUNTS[who])
  if (error != null) throw new Error(`seed sign-in failed for ${who}: ${error.message}`)
  signedIn[who] = client
  return client
}

vi.mock('@/lib/supabase/server', async importOriginal => {
  const original = await importOriginal<typeof import('@/lib/supabase/server')>()
  return {
    ...original,
    createClient: async () => sessionClient(h.as),
    createServiceClient: () => {
      const real = original.createServiceClient()
      return new Proxy(real, {
        get(target, prop, receiver) {
          // The failure seam: the switch's rows sent new-first — the database itself refuses the statement.
          if (prop === 'from' && h.reverseUpsert) {
            return (table: string) => {
              const builder = target.from(table as 'hub_season_calendars')
              if (table !== 'hub_season_calendars') return builder
              return new Proxy(builder, {
                get(b, p, r) {
                  if (p === 'upsert') return (rows: unknown[], opts: unknown) => b.upsert([...(rows as never[])].reverse(), opts as never)
                  return Reflect.get(b, p, r)
                },
              })
            }
          }
          return Reflect.get(target, prop, receiver)
        },
      })
    },
  }
})

import { createSeasonCalendar, deleteSeasonCalendar, saveSeasonCalendar, setDefaultSeasonCalendar } from '@/actions/hub-season-calendar'
import { setLandingPageSeasonCalendar } from '@/actions/landing'
import { UnauthorizedError } from '@/lib/auth/guards'
import { createServiceClient } from '@/lib/supabase/server'
import { getLandingPage } from '@/lib/supabase/landing-queries'

const HUB = 'patagonia'
const SLUGS = ['fa712-p1', 'fa712-p2', 'fa712-p3'] as const
const svc = () => createServiceClient()
const page: Record<string, string> = {}
let bariloche = ''
let magallanes = ''
let icelandDefault = ''

const calendar = (months: number[], species: string[]) => ({
  months: months.map(month => ({ month, note: null, link_label: null, link_href: null })),
  species: species.map(name => ({ name, photo: { path: `${HUB}/_calendar/${name.toLowerCase().replace(/ /g, '-')}.jpg`, alt: name, focus: '50% 50%' }, best_months: [months[0]!], good_months: [], notes: [] })),
})

/** What the page draws of its calendar: months and species names. */
async function drawn(slug: string): Promise<{ months: number[]; species: string[] } | null> {
  const p = await getLandingPage(HUB, slug)
  if (p == null) throw new Error(`page ${slug} not public`)
  const c = p.refs?.seasonCalendar
  return c == null ? null : { months: c.months.map(m => m.month), species: c.species.map(s => s.name) }
}

async function defaults(): Promise<string[]> {
  const { data } = await svc().from('hub_season_calendars').select('name').eq('hub_slug', HUB).eq('is_default', true)
  return (data ?? []).map(r => r.name)
}

async function cleanup() {
  const db = svc()
  const { data: pages } = await db.from('landing_pages').select('id').eq('hub_slug', HUB).in('slug', [...SLUGS])
  const ids = (pages ?? []).map(p => p.id)
  if (ids.length > 0) {
    await db.from('audit_log').delete().in('record_id', ids)
    await db.from('landing_sections').delete().in('page_id', ids)
    await db.from('landing_pages').delete().in('id', ids)
  }
  const { data: cals } = await db.from('hub_season_calendars').select('id').eq('hub_slug', HUB)
  const calIds = (cals ?? []).map(c => c.id)
  if (calIds.length > 0) {
    await db.from('audit_log').delete().in('record_id', calIds)
    await db.from('hub_season_calendars').delete().in('id', calIds)
  }
}

beforeAll(async () => {
  await cleanup()
  for (const slug of SLUGS) {
    const { data, error } = await svc().from('landing_pages').insert({ hub_slug: HUB, slug, meta_title: slug, meta_description: 'FA-7.12 calendar test', h1: slug, visible: true }).select('id').single()
    if (error != null) throw new Error(error.message)
    page[slug] = data.id
    const { error: sErr } = await svc().from('landing_sections').insert({ page_id: data.id, type: 'where_when', position: 0, heading: 'When are you coming?' })
    if (sErr != null) throw new Error(sErr.message)
  }
  const { data: ice } = await svc().from('hub_season_calendars').select('id').eq('hub_slug', 'iceland').eq('is_default', true).single()
  icelandDefault = ice!.id
})

afterAll(cleanup)

beforeEach(() => {
  h.as = 'admin'
  h.reverseUpsert = false
})

describe('named calendars of one hub', () => {
  it('the first calendar of a hub becomes its default; the second does not', async () => {
    const a = await createSeasonCalendar(HUB, 'Bariloche')
    expect(a).toMatchObject({ success: true, changed: true })
    bariloche = (a as { calendarId: string }).calendarId
    const b = await createSeasonCalendar(HUB, 'Magallanes')
    magallanes = (b as { calendarId: string }).calendarId
    expect(await defaults()).toEqual(['Bariloche'])

    expect(await saveSeasonCalendar(bariloche, { name: 'Bariloche', content: calendar([11, 12, 1], ['Brown trout', 'Rainbow trout']) })).toMatchObject({ success: true, changed: true })
    expect(await saveSeasonCalendar(magallanes, { name: 'Magallanes', content: calendar([2, 3], ['Sea-run brown trout']) })).toMatchObject({ success: true, changed: true })
  })

  it('two pages with different calendars show different months and species; a page with no choice shows the default', async () => {
    expect(await setLandingPageSeasonCalendar(page['fa712-p1']!, magallanes)).toEqual({ success: true, changed: true })
    expect(await setLandingPageSeasonCalendar(page['fa712-p2']!, bariloche)).toEqual({ success: true, changed: true })

    expect(await drawn('fa712-p1')).toEqual({ months: [2, 3], species: ['Sea-run brown trout'] })
    expect(await drawn('fa712-p2')).toEqual({ months: [11, 12, 1], species: ['Brown trout', 'Rainbow trout'] })
    expect(await drawn('fa712-p3')).toEqual({ months: [11, 12, 1], species: ['Brown trout', 'Rainbow trout'] })
  })

  it('red proof: a page cannot pick another hub’s calendar', async () => {
    const r = await setLandingPageSeasonCalendar(page['fa712-p3']!, icelandDefault)
    expect(r).toEqual({ success: false, error: 'That calendar belongs to /iceland; a page draws only a calendar of its own hub (/patagonia).' })
    const { data } = await svc().from('landing_pages').select('season_calendar_id').eq('id', page['fa712-p3']!).single()
    expect(data?.season_calendar_id).toBeNull()
  })

  it('red proof: the default cannot be unset or deleted', async () => {
    expect(await setDefaultSeasonCalendar(bariloche, false)).toEqual({ success: false, error: 'A hub always keeps a default calendar: make another calendar the default instead.' })
    expect(await deleteSeasonCalendar(bariloche)).toEqual({ success: false, error: 'This is the default calendar of /patagonia: make another calendar the default first.' })
    expect(await defaults()).toEqual(['Bariloche'])
  })

  it('red proof: a calendar a page chose cannot be deleted — the pages are named', async () => {
    expect(await deleteSeasonCalendar(magallanes)).toEqual({ success: false, error: 'A page draws this calendar: /patagonia/fa712-p1. Pick another calendar on that page first.' })
    const { data } = await svc().from('hub_season_calendars').select('id').eq('id', magallanes)
    expect(data).toHaveLength(1)
    expect(await drawn('fa712-p1')).toEqual({ months: [2, 3], species: ['Sea-run brown trout'] })
  })

  it('switching the default changes only the pages with no choice', async () => {
    expect(await setDefaultSeasonCalendar(magallanes, true)).toEqual({ success: true, changed: true, calendarId: magallanes })
    expect(await defaults()).toEqual(['Magallanes'])
    expect(await drawn('fa712-p3')).toEqual({ months: [2, 3], species: ['Sea-run brown trout'] })
    expect(await drawn('fa712-p2')).toEqual({ months: [11, 12, 1], species: ['Brown trout', 'Rainbow trout'] })
    const { data: audit } = await svc().from('audit_log').select('record_id, old_data, new_data').in('record_id', [bariloche, magallanes]).eq('operation', 'UPDATE').contains('new_data', { is_default: true })
    expect(audit?.map(a => a.record_id)).toContain(magallanes)
  })

  it('the switch is one statement: twenty switches both ways always leave exactly one default', async () => {
    for (let i = 0; i < 20; i++) {
      const target = i % 2 === 0 ? bariloche : magallanes
      const r = await setDefaultSeasonCalendar(target, true)
      expect(r).toMatchObject({ success: true, changed: true })
      expect(await defaults()).toHaveLength(1)
    }
    expect(await defaults()).toEqual(['Magallanes'])
  }, 30_000)

  it('a switch whose statement fails leaves the old default standing — the hub never has none', async () => {
    h.reverseUpsert = true
    const r = await setDefaultSeasonCalendar(bariloche, true)
    expect(r).toEqual({ success: false, error: 'The default could not be changed — the old default stands. Try again, and tell a developer if it keeps happening.' })
    expect(await defaults()).toEqual(['Magallanes'])
    expect(await drawn('fa712-p3')).toEqual({ months: [2, 3], species: ['Sea-run brown trout'] })
  })

  it('a calendar no page chose and not the default can be deleted; the hub’s only calendar cannot', async () => {
    expect(await setLandingPageSeasonCalendar(page['fa712-p2']!, magallanes)).toMatchObject({ success: true })
    expect(await deleteSeasonCalendar(bariloche)).toEqual({ success: true, changed: true })
    expect(await deleteSeasonCalendar(magallanes)).toEqual({ success: false, error: 'This is the only calendar of /patagonia, so it cannot be deleted.' })
    expect(await defaults()).toEqual(['Magallanes'])
  })
})

/**
 * tj review: an empty calendar must not blank a page. Empty = the month picker would not draw: no
 * months, or no species with a photo (where-when-section.tsx). State here: Magallanes is the default
 * and only calendar; p1 and p2 chose it, p3 draws it by default.
 */
describe('an empty calendar cannot blank a page (red proofs)', () => {
  let empty = ''
  const noPhotos = () => {
    const c = calendar([5, 6], ['Perch'])
    return { months: c.months, species: c.species.map(sp => ({ ...sp, photo: null })) }
  }
  const MAGALLANES = calendar([2, 3], ['Sea-run brown trout'])
  async function stored(id: string) {
    const { data } = await svc().from('hub_season_calendars').select('name, months, species, is_default').eq('id', id).single()
    return data
  }

  it('a new calendar starts empty; saving an empty calendar no page draws is allowed (months, no species with a photo)', async () => {
    const r = await createSeasonCalendar(HUB, 'Empty')
    empty = (r as { calendarId: string }).calendarId
    expect(await saveSeasonCalendar(empty, { name: 'Empty', content: noPhotos() })).toMatchObject({ success: true, changed: true })
  })

  it('red proof 1: an empty calendar cannot be made the default — no months, or no species with a photo', async () => {
    const refusal = { success: false, error: '“Empty” is empty, so the pages with no calendar chosen would show no month picker. The month picker needs at least one month and one species with a photo. Fill it in first.' }
    expect(await setDefaultSeasonCalendar(empty, true)).toEqual(refusal)
    expect(await saveSeasonCalendar(empty, { name: 'Empty', content: { months: [], species: calendar([5], ['Perch']).species } })).toMatchObject({ success: true })
    expect(await setDefaultSeasonCalendar(empty, true)).toEqual(refusal)
    expect(await defaults()).toEqual(['Magallanes'])
    expect(await drawn('fa712-p3')).toEqual({ months: [2, 3], species: ['Sea-run brown trout'] })
  })

  it('red proof 2: a page cannot pick an empty calendar', async () => {
    const refusal = { success: false, error: '“Empty” is empty, so this page would show no month picker. The month picker needs at least one month and one species with a photo. Fill it in first, or pick another calendar.' }
    expect(await setLandingPageSeasonCalendar(page['fa712-p3']!, empty)).toEqual(refusal)
    expect(await saveSeasonCalendar(empty, { name: 'Empty', content: noPhotos() })).toMatchObject({ success: true })
    expect(await setLandingPageSeasonCalendar(page['fa712-p3']!, empty)).toEqual(refusal)
    const { data } = await svc().from('landing_pages').select('season_calendar_id').eq('id', page['fa712-p3']!).single()
    expect(data?.season_calendar_id).toBeNull()
  })

  it('red proof 3: a calendar pages draw (chosen or by default) cannot be emptied — the pages are named', async () => {
    const refusal = { success: false, error: 'This would empty a calendar 3 pages draw: /patagonia/fa712-p1, /patagonia/fa712-p2, /patagonia/fa712-p3. The month picker needs at least one month and one species with a photo. Keep them, or pick another calendar on those pages first.' }
    expect(await saveSeasonCalendar(magallanes, { name: 'Magallanes', content: { months: [], species: MAGALLANES.species } })).toEqual(refusal)
    expect(await saveSeasonCalendar(magallanes, { name: 'Magallanes', content: { months: MAGALLANES.months, species: MAGALLANES.species.map(sp => ({ ...sp, photo: null })) } })).toEqual(refusal)
    expect(await stored(magallanes)).toMatchObject({ months: MAGALLANES.months, species: MAGALLANES.species })
    for (const slug of SLUGS) expect(await drawn(slug)).toEqual({ months: [2, 3], species: ['Sea-run brown trout'] })
  })

  it('red proof 3, default only: the pages drawing the default are named', async () => {
    // Fill "Empty", move p1 and p2 to it: Magallanes is drawn only by p3, through the default.
    expect(await saveSeasonCalendar(empty, { name: 'Empty', content: calendar([5, 6], ['Perch']) })).toMatchObject({ success: true, changed: true })
    for (const slug of ['fa712-p1', 'fa712-p2']) expect(await setLandingPageSeasonCalendar(page[slug]!, empty)).toMatchObject({ success: true, changed: true })
    expect(await saveSeasonCalendar(magallanes, { name: 'Magallanes', content: { months: [], species: [] } })).toEqual({
      success: false, error: 'This would empty a calendar a page draws: /patagonia/fa712-p3. The month picker needs at least one month and one species with a photo. Keep them, or pick another calendar on that page first.',
    })
    expect(await drawn('fa712-p3')).toEqual({ months: [2, 3], species: ['Sea-run brown trout'] })
  })

  it('emptying a calendar no page draws stays allowed', async () => {
    for (const slug of ['fa712-p1', 'fa712-p2']) expect(await setLandingPageSeasonCalendar(page[slug]!, magallanes)).toMatchObject({ success: true, changed: true })
    expect(await saveSeasonCalendar(empty, { name: 'Empty', content: { months: [], species: [] } })).toEqual({ success: true, changed: true, calendarId: empty })
    expect(await stored(empty)).toMatchObject({ months: [], species: [] })
  })
})

describe('only an admin calls the calendar actions (red proofs)', () => {
  const UUID = '00000000-0000-4000-8000-000000000712'
  const calls: [string, () => Promise<unknown>][] = [
    ['createSeasonCalendar', () => createSeasonCalendar(HUB, 'Sneaky')],
    ['saveSeasonCalendar', () => saveSeasonCalendar(UUID, { name: 'x', content: {} })],
    ['setDefaultSeasonCalendar', () => setDefaultSeasonCalendar(UUID, true)],
    ['deleteSeasonCalendar', () => deleteSeasonCalendar(UUID)],
  ]
  for (const who of ['angler', 'anon'] as const) {
    it.each(calls)(`${who === 'anon' ? 'signed out' : 'a signed-in angler'}: %s refused`, async (_name, call) => {
      h.as = who
      await expect(call()).rejects.toBeInstanceOf(UnauthorizedError)
    })
  }
  it('nothing was written', async () => {
    const { data } = await svc().from('hub_season_calendars').select('id').eq('name', 'Sneaky')
    expect(data).toEqual([])
  })
})
