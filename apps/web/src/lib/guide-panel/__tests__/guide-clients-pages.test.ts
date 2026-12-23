/**
 * FA-M.23 — the Clients pages against the real local stack, with the sessions of two guides. The clients
 * are made ready with the functions of FA-A.34, never with rows that skip its rule.
 *
 * Mocks: @fa/db/server (createClient → a real signed-in session, createServiceClient → a real service
 * client), next/navigation (redirect / notFound throw), today's date where a test sets it.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@fa/db/database.types'

const h = vi.hoisted(() => ({ sessionClient: null as unknown, today: null as string | null }))

vi.mock('next/navigation', () => ({
  redirect: (url: string) => { throw new Error(`redirect ${url}`) },
  notFound: () => { throw new Error('notFound') },
}))
vi.mock('@fa/core/inquiries/dates', async (original) => {
  const dates = await original<typeof import('@fa/core/inquiries/dates')>()
  return { ...dates, warsawToday: () => h.today ?? dates.warsawToday() }
})
vi.mock('@fa/db/server', async () => {
  const { createClient } = await import('@supabase/supabase-js')
  return {
    createClient: vi.fn(async () => h.sessionClient),
    createServiceClient: vi.fn(() =>
      createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { autoRefreshToken: false, persistSession: false },
      }),
    ),
  }
})

import { confirmTripDates } from '@fa/core/inquiries/care-write'
import { allowNoDates, assignGuide, setGuideAmount } from '@fa/core/inquiries/client-ready-write'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'
import ClientPage, { metadata as cardMetadata } from '@/app/dashboard/clients/[id]/page'
import ClientsPage from '@/app/dashboard/clients/page'

const db = createServiceClient()
const [A, B, C] = [randomUUID(), randomUUID(), randomUUID()]
let users: RoleTestUser[] = []
const cleanUp: (() => Promise<void>)[] = []
const actor = () => ({ kind: 'admin' as const, id: users[0].id })

const session = () => createSupabaseClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
})
async function signIn(user: RoleTestUser | null): Promise<void> {
  const c = session()
  if (user != null) {
    const { error } = await c.auth.signInWithPassword({ email: user.email, password: user.password })
    if (error != null) throw new Error(`sign-in failed: ${error.message}`)
  }
  h.sessionClient = c
}

/** Numbers that can come from nowhere else: the client's price, our commission, the deposit. */
const SECRET = { internal_deal_total_eur: 7654.32, internal_commission_eur: 1357.91, deposit_amount_cents: 246813, deposit_currency: 'EUR', deposit_eur_rate: 1, deposit_eur_rate_at: '2026-12-01' }
const withoutIds = (html: string) => html.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, '')
const SECRET_TEXT = /7[\s,.\u00a0]?654|1[\s,.\u00a0]?357|2[\s,.\u00a0]?468|246813|765432|135791/

interface Client { guideId?: string; row?: Record<string, unknown>; dates?: [string, string] | 'voucher' | null; amount?: string; lines?: { name: string; amount: string }[] }
async function make(name: string, { guideId = A, row = {}, dates = ['2027-05-06', '2027-05-09'], amount = '2000', lines = [] }: Client = {}): Promise<string> {
  const { ids: [id], remove } = await createTestInquiries([{ row: {
    angler_name: name, status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z', trip_country: 'Iceland', party_size: 4,
    angler_phone: '+354 555 0199', ...SECRET, ...row,
  } }])
  cleanUp.push(remove)
  await assign(id, guideId)
  if (dates === 'voucher') await allowNoDates(db, id, { actor: actor() })
  else if (dates != null) await confirmTripDates(db, id, { start: dates[0], end: dates[1], actor: actor() })
  await setGuideAmount(db, id, { form: { amount, currency: 'EUR', lines }, assignmentNo: await assignmentNo(id), actor: actor() })
  return id
}
const assignmentNo = async (id: string) => (await db.from('inquiries').select('guide_assignment_no').eq('id', id).single()).data!.guide_assignment_no
const assign = async (id: string, guideId: string) => assignGuide(db, id, { guideId, assignmentNo: await assignmentNo(id), actor: actor() })

const list = async () => renderToStaticMarkup(await ClientsPage())
const card = async (id: string) => renderToStaticMarkup(await ClientPage({ params: Promise.resolve({ id }) }))
/** The names inside one group, in the order of the page. */
const group = (html: string, name: 'upcoming' | 'undated' | 'past') => {
  const part = html.split(/data-testid="clients-/).find(p => p.startsWith(`${name}"`)) ?? ''
  return [...part.matchAll(/break-words"[^>]*>([^<]+)</g)].map(m => m[1])
}

beforeAll(async () => {
  users = await Promise.all([createRoleTestUser('guide'), createRoleTestUser('guide'), createRoleTestUser('guide')])
  const { error } = await db.from('guides').insert([A, B, C].map((id, i) => (
    { id, user_id: users[i].id, full_name: `Clients Guide ${i}`, country: 'Iceland', slug: `clients-${id}` })))
  if (error != null) throw new Error(error.message)
}, 60_000)
afterAll(async () => {
  for (const remove of cleanUp) await remove()
  await db.from('guides').delete().in('id', [A, B, C])
  await Promise.all(users.map(u => u.remove()))
}, 60_000)

describe('whose clients', () => {
  it('RED: guide B has none of guide A’s clients, on the list or by address; signed out → login', async () => {
    const id = await make('Anna Only-A')
    await signIn(users[0])
    expect(await list()).toContain('Anna Only-A')
    expect(await list()).toContain(`href="/dashboard/clients/${id}"`)
    expect(await card(id)).toContain('Anna Only-A')

    await signIn(users[1])
    const seenByB = await list()
    expect(seenByB).toContain('No clients yet. Confirmed trips will show up here.')
    expect(seenByB).not.toContain('Anna Only-A')
    expect(seenByB).not.toContain(id)
    await expect(card(id)).rejects.toThrow('notFound')
    await expect(card(randomUUID())).rejects.toThrow('notFound')
    await expect(card('not-an-id')).rejects.toThrow('notFound')

    await signIn(null)
    await expect(list()).rejects.toThrow('redirect /login?next=/dashboard/clients')
    await expect(card(id)).rejects.toThrow(`redirect /login?next=${encodeURIComponent(`/dashboard/clients/${id}`)}`)
  })

  it('RED: unconfirmed dates → nowhere; confirmed → on the list; another guide → gone from the first', async () => {
    const id = await make('Bo Waiting', { dates: null, row: { requested_dates: ['2027-07-01'] } })
    await signIn(users[0])
    expect(await list()).not.toContain('Bo Waiting')
    await expect(card(id)).rejects.toThrow('notFound')

    await confirmTripDates(db, id, { start: '2027-07-01', end: '2027-07-02', actor: actor() })
    expect(await list()).toContain('Bo Waiting')
    expect(await card(id)).toContain('1–2 Jul 2027 · 4 anglers')

    await assign(id, B)
    expect(await list()).not.toContain('Bo Waiting')
    await expect(card(id)).rejects.toThrow('notFound')
  })

  it('RED: a cancelled client is not found', async () => {
    const id = await make('Carl Cancelled')
    await signIn(users[0])
    expect(await card(id)).toContain('Carl Cancelled')
    await db.from('inquiries').update({ status: 'cancelled' }).eq('id', id)
    expect(await list()).not.toContain('Carl Cancelled')
    await expect(card(id)).rejects.toThrow('notFound')
  })
})

describe('what is on the pages', () => {
  it('the amount with a breakdown shows its lines, without one only the total; never our numbers', async () => {
    const [split, plain] = [
      await make('Dora Split', { lines: [{ name: 'Guiding, 4 days', amount: '1600' }, { name: 'Boat', amount: '400' }] }),
      await make('Egon Plain', { amount: '1250.50' }),
    ]
    await signIn(users[0])
    const withLines = await card(split)
    const amounts = [...withLines.matchAll(/tabular-nums">([^<]+)</g)].map(m => m[1].replaceAll('\u00a0', ' '))
    expect(amounts).toEqual(['EUR 2 000', 'EUR 1 600', 'EUR 400'])
    expect(withLines).toContain('Guiding, 4 days')
    expect(withLines.match(/client-amount-line/g)).toHaveLength(2)

    const total = await card(plain)
    expect(total.replaceAll('\u00a0', ' ')).toContain('EUR 1 250.50')
    expect(total).not.toContain('client-amount-line')

    for (const html of [withLines, total, await list()]) expect(withoutIds(html)).not.toMatch(SECRET_TEXT)
    expect(cardMetadata.title).toBe('Client — Guide Dashboard')
  })

  it('contact buttons: all three, also without a country code; no phone → only Email; no email → no Email', async () => {
    const buttons = async (row: Record<string, unknown>) => {
      const html = await card(await make('Fay Contact', { row }))
      return [...html.matchAll(/<a href="([^"]+)"[^>]*>(Call|WhatsApp|Email)</g)].map(m => [m[2], m[1]])
    }
    await signIn(users[0])
    const email = { angler_email: 'fay@seed.test' }
    expect(await buttons(email)).toEqual([['Call', 'tel:+3545550199'], ['WhatsApp', 'https://wa.me/3545550199'], ['Email', 'mailto:fay@seed.test']])
    expect(await buttons({ ...email, angler_phone: '555 0199 22' })).toEqual([['Call', 'tel:555019922'], ['WhatsApp', 'https://wa.me/555019922'], ['Email', 'mailto:fay@seed.test']])
    expect(await buttons({ ...email, angler_phone: null })).toEqual([['Email', 'mailto:fay@seed.test']])
    expect(await buttons({ angler_email: '' })).toEqual([['Call', 'tel:+3545550199'], ['WhatsApp', 'https://wa.me/3545550199']])
  })

  it('groups, their order and the Warsaw day; Past is collapsed; a group with no clients is not shown', async () => {
    await signIn(users[2])
    await make('Later', { guideId: C, dates: ['2027-06-20', '2027-06-20'], row: { party_size: 1 } })
    expect(await list()).not.toMatch(/clients-(undated|past)/)
    await make('Ends today', { guideId: C, dates: ['2027-05-06', '2027-05-09'] })
    await make('Ended yesterday', { guideId: C, dates: ['2027-05-05', '2027-05-08'] })
    await make('Long ago', { guideId: C, dates: ['2027-01-05', '2027-01-08'] })
    await make('Tom Voucher', { guideId: C, dates: 'voucher' })
    await make('Ada Voucher', { guideId: C, dates: 'voucher' })

    h.today = '2027-05-09'
    const html = await list().finally(() => { h.today = null })
    expect(group(html, 'upcoming')).toEqual(['Ends today', 'Later'])
    expect(group(html, 'undated')).toEqual(['Ada Voucher', 'Tom Voucher'])
    expect(group(html, 'past')).toEqual(['Ended yesterday', 'Long ago'])
    expect(html).toMatch(/<details[^>]*data-testid="clients-past"/)
    expect(html).not.toMatch(/<details[^>]*\sopen/)
    expect(html).toContain('1 angler · Iceland')
  })
})
