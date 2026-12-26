/**
 * "Opieka" (FA-A.29), against the real local Auth and database. The fakes are Next's request scope only.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@fa/core/inquiries/care-board', async (original) => {
  const real = await original<typeof import('@fa/core/inquiries/care-board')>()
  return { ...real, readCareBoard: vi.fn(real.readCareBoard) }
})

import { addDays } from '@fa/core/inquiries/care'
import { readCareBoard } from '@fa/core/inquiries/care-board'
import { warsawToday } from '@fa/core/inquiries/dates'
import { signIn } from '@/actions/auth'
import * as actions from '@/actions/care'
import PanelLayout from '@/app/(panel)/layout'
import CarePage from '@/app/(panel)/care/page'
import { CareScreen } from '@/components/care/care-screen'

const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026', id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const NAME = 'FA-A.29 care client'
const PAID = { status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z', angler_name: NAME }
const TODAY = warsawToday()

const db = createServiceClient()
let guide: RoleTestUser
let cleanUp: (() => Promise<void>)[] = []
beforeAll(async () => { guide = await createRoleTestUser('guide') })
afterAll(async () => { await guide.remove() })
beforeEach(() => { jar.clear(); vi.clearAllMocks() })
afterEach(async () => {
  for (const remove of cleanUp) await remove()
  cleanUp = []
})

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}
async function make(row: Record<string, unknown> = {}): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row: { ...PAID, ...row } }])
  cleanUp.push(remove)
  return ids[0]
}
async function stateOf(id: string) {
  const { data: care } = await db.from('inquiry_care').select('*').eq('inquiry_id', id).maybeSingle()
  // By type: two events of one test can share a timestamp.
  const { data: events } = await db.from('inquiry_events').select('type, actor_kind, actor_id, payload').eq('inquiry_id', id).order('type')
  return { care, events: events! }
}
const page = async () => renderToStaticMarkup(await CarePage({}))

/** One valid call of every action; a new action without a line here fails the type check. */
const calls: Record<keyof typeof actions, (inquiryId: string) => Promise<unknown>> = {
  confirmDates: inquiryId => actions.confirmDates({ inquiryId, start: addDays(TODAY, 30), end: addDays(TODAY, 33) }),
  changeDates:  inquiryId => actions.changeDates({ inquiryId, from: { start: TODAY, end: TODAY }, to: { start: addDays(TODAY, 30), end: addDays(TODAY, 33) } }),
  notifyGuideOfDates: inquiryId => actions.notifyGuideOfDates({ inquiryId }),
  markDone:     inquiryId => actions.markDone({ inquiryId, contact: 'cared' }),
}
const NAMES = Object.keys(calls) as (keyof typeof calls)[]

describe('RED: nobody but staff gets the page or an action', () => {
  it.each([['a guide', () => guide], ['an angler', () => ANGLER]])('%s: "No access", and the board is not even read', async (_who, account) => {
    await make()
    await signInAs(account())
    expect(await page()).toBe('')
    const screen = renderToStaticMarkup(await PanelLayout({ children: await CarePage({}) }))
    expect(screen).toContain('No access')
    expect(screen).not.toContain(NAME)
    expect(readCareBoard).not.toHaveBeenCalled()
  })

  it('an anonymous visitor', async () => {
    expect(await page()).toBe('')
    expect(readCareBoard).not.toHaveBeenCalled()
  })

  it.each(NAMES)('%s is refused without a session, to a guide and to an angler, and writes nothing', async (name) => {
    const id = await make()
    await expect(calls[name](id)).rejects.toThrow('Not authenticated')
    for (const account of [guide, ANGLER]) {
      await signInAs(account)
      await expect(calls[name](id)).rejects.toThrow('staff role required')
    }
    expect(await stateOf(id)).toEqual({ care: null, events: [] })
  })
})

describe.each([['staff', STAFF], ['admin', ADMIN]])('%s', (_role, account) => {
  beforeEach(() => signInAs(account))

  it('confirms the prefilled dates, then "30 dni przed" shows; "Zrobione" removes it and records the person', async () => {
    const id = await make({ requested_dates: [addDays(TODAY, 33), addDays(TODAY, 30)] })
    let html = await page()
    expect(html).toContain('Na dziś (')
    expect(html).toContain(`value="${addDays(TODAY, 30)}"`)
    expect(html).toContain(`value="${addDays(TODAY, 33)}"`)

    expect(await calls.confirmDates(id)).toEqual({ ok: true })
    const due = async () => (await readCareBoard()).due.filter(d => d.trip.id === id).map(d => d.kind)
    expect(await due()).toEqual(['cared', 'before_30'])
    html = await page()
    expect(html).toContain('30 dni przed: logistyka, sprzęt')

    expect(await actions.markDone({ inquiryId: id, contact: 'before_30' })).toEqual({ ok: true })
    expect(await due()).toEqual(['cared'])
    const { care, events } = await stateOf(id)
    expect(care).toMatchObject({ before_30_by: account.id, dates_confirmed_by: account.id })
    expect(events).toEqual([
      { type: 'trip.care_contact_done', actor_kind: 'admin', actor_id: account.id, payload: { contact: 'before_30' } },
      { type: 'trip.dates_confirmed', actor_kind: 'admin', actor_id: account.id, payload: { trip_start: addDays(TODAY, 30), trip_end: addDays(TODAY, 33) } },
    ])
  })

  it('a second tick or a second confirmation is refused as stale and writes nothing more', async () => {
    const id = await make()
    expect(await calls.markDone(id)).toEqual({ ok: true })
    expect(await calls.markDone(id)).toMatchObject({ ok: false, reason: 'stale' })
    expect(await calls.confirmDates(id)).toEqual({ ok: true })
    expect(await calls.confirmDates(id)).toMatchObject({ ok: false, reason: 'stale' })
    expect(await actions.markDone({ inquiryId: id, contact: 'before_7' })).toMatchObject({ ok: false, reason: 'refused' })
    expect((await stateOf(id)).events.map(e => e.type)).toEqual(['trip.care_contact_done', 'trip.dates_confirmed'])
  })

  it('a value that is not valid is refused before the database', async () => {
    const id = await make()
    expect(await actions.markDone({ inquiryId: id, contact: 'handover' })).toMatchObject({ ok: false, reason: 'refused' })
    expect(await actions.confirmDates({ inquiryId: id, start: 'soon', end: addDays(TODAY, 3) })).toMatchObject({ ok: false, reason: 'refused' })
    expect(await actions.confirmDates({ inquiryId: id, start: addDays(TODAY, 4), end: addDays(TODAY, 3) })).toMatchObject({ ok: false, reason: 'refused' })
    expect(await stateOf(id)).toEqual({ care: null, events: [] })
  })
})

it('"Na dziś" with nothing due says "Nic na dziś"', () => {
  const html = renderToStaticMarkup(<CareScreen board={{ today: TODAY, due: [], trips: [] }} />)
  expect(html).toContain('Na dziś (0)')
  expect(html).toContain('Nic na dziś')
})
