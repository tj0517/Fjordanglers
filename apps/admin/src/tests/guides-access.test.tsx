/**
 * Who may open a guide's card and save on it (FA-A.11), against the real local Auth and database. The
 * fakes are Next's request scope (a cookie jar, `revalidatePath`); the data layer is spied, not replaced.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { auditOf, createTestGuide, type TestGuide } from '@fa/db/testing/guide-facts'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@fa/db/guides/overview', async (original) => {
  const real = await original<typeof import('@fa/db/guides/overview')>()
  return { ...real, listGuides: vi.fn(real.listGuides), readGuideCard: vi.fn(real.readGuideCard) }
})

import { listGuides, readGuideCard } from '@fa/db/guides/overview'
import { signIn } from '@/actions/auth'
import * as actions from '@/actions/guides'
import PanelLayout from '@/app/(panel)/layout'
import GuideCardPage from '@/app/(panel)/guides/[id]/page'
import GuidesPage from '@/app/(panel)/guides/page'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026', id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const FORM = { name: 'Full day', currency: 'NZD', validFrom: '', validTo: '', prices: [{ anglers: '2', price: '1100' }] }
const ENTRY = { name: 'Half day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: 60_000 }] }

let guideAccount: RoleTestUser
let guide: TestGuide
let valueId = ''
let entryId = ''

beforeAll(async () => { guideAccount = await createRoleTestUser('guide') })
afterAll(async () => { await guideAccount.remove() })
beforeEach(async () => {
  jar.clear()
  vi.clearAllMocks()
  guide = await createTestGuide('FA-A.11 access guide')
  valueId = await guide.propose('base', 'Taupō')
  entryId = await guide.proposePrice(ENTRY)
})
afterEach(async () => { await guide.remove() })

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}

const card = (id: string) => GuideCardPage({ params: Promise.resolve({ id }) })

/** One valid call of every action the module exports; a new action without a line here fails the type check. */
const calls: Record<keyof typeof actions, () => Promise<unknown>> = {
  addField:    () => actions.addField({ guideId: guide.id, key: 'region', text: 'Waikato' }),
  decideField: () => actions.decideField({ guideId: guide.id, key: 'base', valueId, decision: { kind: 'confirm' } }),
  addPrice:    () => actions.addPrice({ guideId: guide.id, form: FORM }),
  decidePrice: () => actions.decidePrice({ guideId: guide.id, entryId, decision: { kind: 'confirm' } }),
}

describe('RED: a guide account', () => {
  it('on /guides and on a card gets "No access", and no data is queried', async () => {
    await signInAs(guideAccount)
    for (const page of [await GuidesPage({}), await card(guide.id)]) {
      expect(renderToStaticMarkup(page)).toBe('')
      const screen = renderToStaticMarkup(await PanelLayout({ children: page }))
      expect(screen).toContain('No access')
      expect(screen).not.toContain(guide.name)
    }
    expect(listGuides).not.toHaveBeenCalled()
    expect(readGuideCard).not.toHaveBeenCalled()
  })

  it.each(Object.keys(calls) as (keyof typeof calls)[])('%s is refused and writes nothing; so it is without a session', async (name) => {
    const before = [await guide.fields(), await guide.prices()]
    await expect(calls[name]()).rejects.toThrow('Not authenticated')
    await signInAs(guideAccount)
    await expect(calls[name]()).rejects.toThrow('staff role required')
    expect([await guide.fields(), await guide.prices()]).toEqual(before)
  })
})

describe.each([['staff', STAFF], ['admin', ADMIN]])('%s', (_role, account) => {
  beforeEach(() => signInAs(account))

  it('opens the card', async () => {
    const html = renderToStaticMarkup(await card(guide.id))
    expect(html).toContain(guide.name)
    expect(html).toContain('Taupō')
    expect(html).not.toContain('No data yet')
  })

  it('saves with every action, as that person', async () => {
    for (const [name, call] of Object.entries(calls)) expect(await call(), name).toEqual({ ok: true })
    const { region, base } = await guide.fields()
    expect([region.confirmed?.decidedBy, base.confirmed?.decidedBy]).toEqual([account.id, account.id])
    expect((await guide.prices()).map(p => [p.state, p.decidedBy])).toEqual([['confirmed', account.id], ['confirmed', account.id]])
    expect((await auditOf(valueId)).at(-1)?.changed_by).toBe(account.id)
  })
})

describe('staff', () => {
  beforeEach(() => signInAs(STAFF))

  it('an empty card says so', async () => {
    const empty = await createTestGuide('FA-A.11 empty guide')
    try {
      expect(renderToStaticMarkup(await card(empty.id))).toContain('No data yet. Waiting for the conversation import.')
    } finally {
      await empty.remove()
    }
  })

  it('values, quotes and sources are plain text, never HTML', async () => {
    await guide.propose('region', '<img src=x onerror=alert(1)>', '<script>alert(2)</script>')
    const html = renderToStaticMarkup(await card(guide.id))
    expect(html).toContain('&lt;img src=x')
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toMatch(/<img|<script/)
  })

  it.each(['not-a-uuid', 'a1100000-0000-4000-8000-0000000000ff'])('an address without a guide (%s) is "not found"', async (id) => {
    await expect(card(id)).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
  })

  it('RED: malformed input is refused before the data layer', async () => {
    const inputs: [(input: unknown) => Promise<unknown>, unknown][] = [
      [actions.addField, null],
      [actions.addField, { guideId: guide.id, key: 'agreement_proof', text: '/etc/passwd' }],
      [actions.addField, { guideId: 'x', key: 'base', text: 'y' }],
      [actions.decideField, { guideId: guide.id, key: 'base', valueId, decision: { kind: 'delete' } }],
      [actions.addPrice, { guideId: guide.id, form: { ...FORM, prices: [{ anglers: 2, price: 1100 }] } }],
      [actions.decidePrice, { guideId: guide.id, entryId, decision: { kind: 'confirm', answer: { replace: ['x'] } } }],
    ]
    const before = [await guide.fields(), await guide.prices()]
    for (const [action, input] of inputs) expect(await action(input)).toMatchObject({ ok: false, reason: 'refused' })
    expect([await guide.fields(), await guide.prices()]).toEqual(before)
  })

  it('a refusal says why: a clash, somebody decided first, an unclear price', async () => {
    const add = (form: typeof FORM) => actions.addPrice({ guideId: guide.id, form })
    expect(await add(FORM)).toEqual({ ok: true })
    expect(await add(FORM)).toMatchObject({ ok: false, reason: 'clash' })
    expect(await add({ ...FORM, prices: [{ anglers: '2', price: '1,100' }] })).toMatchObject({ ok: false, reason: 'refused', message: expect.stringContaining('1100.50') })
    await calls.decideField()
    expect(await calls.decideField()).toMatchObject({ ok: false, reason: 'stale', message: expect.stringContaining('Someone else') })
  })
})
