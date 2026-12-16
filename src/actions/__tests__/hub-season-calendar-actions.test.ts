/**
 * The hub season calendar's save (tj 2026-12-13) against the local Supabase stack — the landing
 * actions' setup: the guard is the real `requireAdmin()` with `createClient` replaced by a seed user's
 * session, the service client is the real one except the Storage seam (CI runs without storage-api).
 * Works on the `norway` hub, which has no calendar; deletes its row and audit rows after.
 *
 * Red proofs: a non-admin / signed-out caller (save and upload URL) · an unknown hub · content failing
 * the schema · a photo outside the hub's folder · an anon write straight to the table (RLS).
 */
import { vi, describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'

const h = vi.hoisted(() => ({
  as: 'admin' as 'admin' | 'angler' | 'anon',
  signedUploadCalls: [] as { bucket: string; path: string }[],
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock('next/cache', () => ({
  updateTag: h.updateTag,
  revalidateTag: vi.fn(),
  revalidatePath: h.revalidatePath,
  unstable_cache: <T,>(fn: T) => fn,
}))

const ACCOUNTS = {
  admin:  { email: 'admin@seed.test',  password: 'seed-admin-password-2026' },
  angler: { email: 'angler@seed.test', password: 'seed-angler-password-2026' },
} as const
const signedIn: Partial<Record<'admin' | 'angler', SupabaseClient<Database>>> = {}

function anonClient(): SupabaseClient<Database> {
  return createSupabase<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function sessionClient(who: 'admin' | 'angler' | 'anon'): Promise<SupabaseClient<Database>> {
  const client = anonClient()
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
          if (prop === 'storage') {
            return {
              from: (bucket: string) => ({
                createSignedUploadUrl: async (path: string) => {
                  h.signedUploadCalls.push({ bucket, path })
                  return { data: { signedUrl: `http://storage.test/${path}?token=t`, path, token: 'test-token' }, error: null }
                },
              }),
            }
          }
          return Reflect.get(target, prop, receiver)
        },
      })
    },
  }
})

import { saveHubSeasonCalendar } from '@/actions/hub-season-calendar'
import { requestHubCalendarUploadUrl } from '@/actions/landing'
import { UnauthorizedError } from '@/lib/auth/guards'
import { createServiceClient } from '@/lib/supabase/server'

const HUB = 'norway'
const photo = (path: string, alt = 'A fish') => ({ path, alt, focus: '50% 50%' })
const content = (over: Record<string, unknown> = {}) => ({
  months: [{ month: 6, note: 'Early summer', link_label: null, link_href: null }, { month: 7, note: null, link_label: null, link_href: null }],
  species: [{ name: 'Atlantic salmon', photo: photo('norway/_calendar/salmon.jpg'), best_months: [7], good_months: [6], notes: [] }],
  ...over,
}) as never

async function row() {
  const { data } = await createServiceClient().from('hub_season_calendars').select('id, months, species').eq('hub_slug', HUB).maybeSingle()
  return data
}
/**
 * This hub's calendar audit rows only — an INSERT names the hub, an UPDATE is found by the row's id.
 * FA-7.12: hub-season-calendars-named.test.ts writes calendar audit rows of another hub at the same
 * time (vitest runs files in parallel), so neither file may read or delete the other's.
 */
async function auditFilter(): Promise<string> {
  const { data } = await createServiceClient().from('hub_season_calendars').select('id').eq('hub_slug', HUB)
  const ids = (data ?? []).map(c => c.id)
  return [`new_data->>hub_slug.eq.${HUB}`, ...(ids.length > 0 ? [`record_id.in.(${ids.join(',')})`] : [])].join(',')
}
async function auditRows() {
  const { data } = await createServiceClient().from('audit_log').select('operation, record_id').eq('table_name', 'hub_season_calendars').or(await auditFilter())
  return data ?? []
}
async function cleanUp() {
  const db = createServiceClient()
  await db.from('audit_log').delete().eq('table_name', 'hub_season_calendars').or(await auditFilter())
  await db.from('hub_season_calendars').delete().eq('hub_slug', HUB)
}

beforeAll(cleanUp)
afterAll(cleanUp)
beforeEach(() => {
  h.as = 'admin'
  h.signedUploadCalls.length = 0
  h.updateTag.mockClear()
  h.revalidatePath.mockClear()
})

describe('only an admin writes the calendar (red proofs)', () => {
  for (const who of ['angler', 'anon'] as const) {
    it(`${who === 'anon' ? 'signed out' : 'a signed-in angler'}: save and upload URL refused, nothing written`, async () => {
      h.as = who
      await expect(saveHubSeasonCalendar(HUB, content())).rejects.toThrow(UnauthorizedError)
      await expect(requestHubCalendarUploadUrl(HUB, { contentType: 'image/jpeg', size: 1000 })).rejects.toThrow(UnauthorizedError)
      h.as = 'admin'
      expect(await row()).toBeNull()
      expect(await auditRows()).toHaveLength(0)
      expect(h.signedUploadCalls).toHaveLength(0)
    })
  }

  it('the browser keys cannot write the table directly (RLS + revoked privileges), but can read it', async () => {
    const anon = anonClient()
    const { error } = await anon.from('hub_season_calendars').insert({ hub_slug: HUB, months: [], species: [] })
    expect(error).not.toBeNull()
    expect(await row()).toBeNull()
    const { data, error: readError } = await anon.from('hub_season_calendars').select('hub_slug').eq('hub_slug', 'iceland')
    expect(readError).toBeNull()
    expect(data).toEqual([{ hub_slug: 'iceland' }])
  })
})

describe('saveHubSeasonCalendar', () => {
  it('an unknown hub is refused before the database', async () => {
    expect(await saveHubSeasonCalendar('atlantis', content())).toEqual({ success: false, error: 'Unknown hub' })
  })

  it('a month outside 1–12 is refused with a message at that field (red proof)', async () => {
    const result = await saveHubSeasonCalendar(HUB, content({ months: [{ month: 13, note: null, link_label: null, link_href: null }] }))
    expect(result).toMatchObject({ success: false, fieldErrors: { 'content.months.0.month': 'A month is 1–12' } })
    expect(await row()).toBeNull()
  })

  it('a photo outside the hub’s folder is refused (red proof)', async () => {
    const result = await saveHubSeasonCalendar(HUB, content({
      species: [{ name: 'Salmon', photo: photo('iceland/trips/x.jpg'), best_months: [7], good_months: [], notes: [] }],
    }))
    expect(result).toMatchObject({ success: false, fieldErrors: { 'content.species.0.photo': expect.stringMatching(/not in this hub’s library/) } })
    expect(await row()).toBeNull()
  })

  it('creates the row, audits it and expires the landing cache; the same save again changes nothing', async () => {
    expect(await saveHubSeasonCalendar(HUB, content())).toEqual({ success: true, changed: true })
    const saved = await row()
    expect(saved?.months).toEqual([{ month: 6, note: 'Early summer', link_label: null, link_href: null }, { month: 7, note: null, link_label: null, link_href: null }])
    expect(saved?.species).toEqual([{ name: 'Atlantic salmon', photo: photo('norway/_calendar/salmon.jpg'), best_months: [7], good_months: [6], notes: [] }])
    expect(await auditRows()).toEqual([{ operation: 'INSERT', record_id: saved?.id }])
    expect(h.updateTag).toHaveBeenCalledWith('landing')
    expect(h.revalidatePath).toHaveBeenCalledWith('/admin/hubs/norway')

    expect(await saveHubSeasonCalendar(HUB, content())).toEqual({ success: true, changed: false })
    expect(await auditRows()).toHaveLength(1)
  })

  it('an edit updates the row and writes one UPDATE audit row', async () => {
    expect(await saveHubSeasonCalendar(HUB, content({ months: [{ month: 8, note: null, link_label: null, link_href: null }] }))).toEqual({ success: true, changed: true })
    expect((await row())?.months).toEqual([{ month: 8, note: null, link_label: null, link_href: null }])
    expect((await auditRows()).map(a => a.operation).sort()).toEqual(['INSERT', 'UPDATE'])
  })
})

describe('requestHubCalendarUploadUrl', () => {
  it('signs one new object under <hub>/_calendar/, never a page folder', async () => {
    const result = await requestHubCalendarUploadUrl(HUB, { contentType: 'image/webp', size: 2_000_000 })
    expect(result).toMatchObject({ success: true, path: expect.stringMatching(/^norway\/_calendar\/[0-9a-f-]{36}\.webp$/) })
    expect(h.signedUploadCalls).toEqual([{ bucket: 'landing', path: (result as { path: string }).path }])
  })

  it('an unknown hub and a non-image are refused (red proof)', async () => {
    expect(await requestHubCalendarUploadUrl('atlantis', { contentType: 'image/webp', size: 1000 })).toEqual({ success: false, error: 'Unknown hub' })
    expect(await requestHubCalendarUploadUrl(HUB, { contentType: 'text/html', size: 1000 })).toEqual({ success: false, error: 'Use a JPG, PNG or WebP photo, or a PDF.' })
    expect(h.signedUploadCalls).toHaveLength(0)
  })
})
