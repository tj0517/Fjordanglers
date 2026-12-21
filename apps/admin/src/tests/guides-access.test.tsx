/**
 * Who may open a guide's card and save on it (FA-A.11), against the real local Auth and database. The
 * fakes are Next's request scope (a cookie jar, `revalidatePath`); the data layer is spied, not replaced.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readGuideAreas } from '@fa/db/guides/areas'
import { createServiceClient } from '@fa/db/server'
import { auditOf, createTestGuide, squares, type TestGuide } from '@fa/db/testing/guide-facts'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// FA-A.15: the run searches with a fake embedder and asks a fake model; the database is real.
const model = vi.hoisted(() => ({ ask: vi.fn() }))
vi.mock('@/lib/core-deps', async (original) => {
  const real = await original<typeof import('@/lib/core-deps')>()
  const { fakeEmbedder } = await import('@fa/core/archive/testing-embedder')
  return { ...real, guideFactsDeps: () => ({ embedder: fakeEmbedder('fake-guides-access'), ask: model.ask }) }
})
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
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const FORM = { name: 'Full day', areaId: '', currency: 'NZD', validFrom: '', validTo: '', prices: [{ anglers: '2', price: '1100' }] }
const ENTRY = { name: 'Half day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: 60_000 }] }

let guideAccount: RoleTestUser
let guide: TestGuide
let valueId = ''
let entryId = ''
let areaId = ''

beforeAll(async () => { guideAccount = await createRoleTestUser('guide') })
afterAll(async () => { await guideAccount.remove() })
beforeEach(async () => {
  jar.clear()
  vi.clearAllMocks()
  guide = await createTestGuide('FA-A.11 access guide')
  valueId = await guide.propose('base', 'Taupō')
  entryId = await guide.proposePrice(ENTRY)
  areaId = await guide.area('Lake Taupō', STAFF.id)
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
  addArea:     () => actions.addArea({ guideId: guide.id, name: 'Two lakes', shape: squares([176, -38], [177, -38]) }),
  renameArea:  () => actions.renameArea({ guideId: guide.id, areaId, version: 1, name: 'Taupō' }),
  reshapeArea: () => actions.reshapeArea({ guideId: guide.id, areaId, version: 2, shape: squares([175, -39]) }),
  deleteArea:  () => actions.deleteArea({ guideId: guide.id, areaId, version: 3, pinned: [], choice: null }),
  extractFromConversations: () => actions.extractFromConversations({ guideId: guide.id }),
  readSourceConversation:   () => actions.readSourceConversation({ guideId: guide.id, messageId: valueId }),
}
/** The actions that save something on the card; the two of FA-A.15 answer otherwise and are tested below. */
const SAVES = ['addField', 'decideField', 'addPrice', 'decidePrice', 'addArea', 'renameArea', 'reshapeArea', 'deleteArea'] as const
const runsOf = async (guideId: string) =>
  (await createServiceClient().from('guide_fact_runs').select('started_by, status').eq('guide_id', guideId)).data ?? []
const stored = async () => [await guide.fields(), await guide.prices(), await readGuideAreas(guide.id), await runsOf(guide.id)]

describe.each([['a guide', () => guideAccount], ['an angler', () => ANGLER]])('RED: %s account', (_role, account) => {
  it('on /guides and on a card gets "No access", and no data is queried', async () => {
    await signInAs(account())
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
    const before = await stored()
    await expect(calls[name]()).rejects.toThrow('Not authenticated')
    await signInAs(account())
    await expect(calls[name]()).rejects.toThrow('staff role required')
    expect(await stored()).toEqual(before)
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
    for (const name of SAVES) expect(await calls[name](), name).toEqual({ ok: true })
    const { region, base } = await guide.fields()
    expect([region.confirmed?.decidedBy, base.confirmed?.decidedBy]).toEqual([account.id, account.id])
    expect((await guide.prices()).map(p => [p.state, p.decidedBy])).toEqual([['confirmed', account.id], ['confirmed', account.id]])
    expect((await auditOf(valueId)).at(-1)?.changed_by).toBe(account.id)
    expect((await readGuideAreas(guide.id)).map(a => a.name)).toEqual(['Two lakes'])
    expect((await auditOf(areaId)).map(a => a.changed_by)).toEqual([STAFF.id, account.id, account.id, account.id])
  })

  it('runs the extraction as that person, recorded even with nothing found; a foreign message opens nothing', async () => {
    expect(model.ask).not.toHaveBeenCalled()
    expect(await calls.extractFromConversations()).toEqual({ ok: true, written: 0, rejected: 0, complete: true })
    expect(await runsOf(guide.id)).toEqual([{ started_by: account.id, status: 'done' }])
    expect(await calls.readSourceConversation()).toBeNull()
    expect(await actions.extractFromConversations({ guideId: 'not-an-id' })).toEqual({ ok: false, message: 'Not saved: this value is not valid.' })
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

  it('the card counts only this guide’s indexed conversations (FA-A.14)', async () => {
    const empty = await createTestGuide('FA-A.14 guide without conversations')
    try {
      expect(renderToStaticMarkup(await card(empty.id))).toContain('Conversations indexed: 0/0')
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
    const before = await stored()
    for (const [action, input] of inputs) expect(await action(input)).toMatchObject({ ok: false, reason: 'refused' })
    expect(await stored()).toEqual(before)
  })

  it('RED: a shape or a name that is wrong is refused with the reason, and nothing is written', async () => {
    const before = await stored()
    const ring = (...points: number[][]) => ({ type: 'MultiPolygon', coordinates: [[points]] })
    const shapes: [string, unknown, string][] = [
      ['a point', { type: 'Point', coordinates: [1, 1] }, 'closed shapes'],
      ['a line', { type: 'LineString', coordinates: [[1, 1], [2, 2]] }, 'closed shapes'],
      ['nothing drawn', { type: 'MultiPolygon', coordinates: [] }, 'at least one shape'],
      ['an open outline', ring([0, 0], [1, 0], [1, 1], [0, 1]), 'closed shapes'],
      ['self-crossing', ring([0, 0], [2, 2], [2, 0], [0, 2], [0, 0]), 'crosses itself'],
      ['off the map', ring([179, 0], [181, 0], [181, 1], [179, 0]), 'edge of the world'],
      ['too many points', ring(...Array(2001).fill([0, 0])), 'too many points'],
    ]
    for (const [name, shape, message] of shapes) {
      const refusal = { ok: false, reason: 'refused', message: expect.stringContaining(message) }
      expect(await actions.addArea({ guideId: guide.id, name: 'X', shape }), name).toMatchObject(refusal)
      expect(await actions.reshapeArea({ guideId: guide.id, areaId, version: 1, shape }), name).toMatchObject(refusal)
    }
    const good = squares([176, -38])
    for (const [name, message] of [[' ', 'Enter a name'], ['x'.repeat(101), 'too long'], ['a\nb', 'one line'], ['LAKE taupō', 'already has an area']]) {
      expect(await actions.addArea({ guideId: guide.id, name, shape: good }), name).toMatchObject({ ok: false, message: expect.stringContaining(message) })
    }
    expect(await stored()).toEqual(before)
  })

  it('RED: another guide’s area cannot be changed from this card, nor a price pinned to it', async () => {
    const other = await createTestGuide('FA-A.12 other guide')
    try {
      const theirs = await other.area('Theirs', STAFF.id)
      const target = { guideId: guide.id, areaId: theirs, version: 1 }
      const refusal = { ok: false, reason: 'stale' }
      expect(await actions.renameArea({ ...target, name: 'Mine' })).toMatchObject(refusal)
      expect(await actions.reshapeArea({ ...target, shape: squares([1, 1]) })).toMatchObject(refusal)
      expect(await actions.deleteArea({ ...target, pinned: [], choice: null })).toMatchObject(refusal)
      expect(await actions.addPrice({ guideId: guide.id, form: { ...FORM, areaId: theirs } })).toMatchObject(refusal)
      expect(await readGuideAreas(other.id)).toMatchObject([{ name: 'Theirs', version: 1 }])
      expect((await guide.prices()).map(p => p.areaId)).toEqual([null])
    } finally {
      await other.remove()
    }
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
