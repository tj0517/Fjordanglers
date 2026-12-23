/**
 * Who may open Locations and save on them (FA-A.17), and what the card draws, against the real local
 * Auth and database. As in guides-access.test.tsx: only Next's request scope and the model are fake.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServiceClient } from '@fa/db/server'
import { createTestGuide, type TestGuide } from '@fa/db/testing/guide-facts'
import { createLocationFixtures } from '@fa/db/testing/locations'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), useRouter: () => ({ push: vi.fn() }) }))
const model = vi.hoisted(() => ({ ask: vi.fn() }))
vi.mock('@/lib/core-deps', async original => ({
  ...await original<typeof import('@/lib/core-deps')>(), locationFactsDeps: () => ({ ask: model.ask }),
}))
vi.mock('@fa/db/locations/read', async (original) => {
  const real = await original<typeof import('@fa/db/locations/read')>()
  return { ...real, listLocations: vi.fn(real.listLocations), readLocationCard: vi.fn(real.readLocationCard) }
})

import { listLocations, readLocationCard } from '@fa/db/locations/read'
import { LOCATION_MESSAGES_PER_RUN, finishLocationRun, startLocationRun } from '@fa/db/locations/fact-runs'
import { addLocationField, proposeLocationField, setLocationGuides } from '@fa/db/locations/write'
import { signIn } from '@/actions/auth'
import * as actions from '@/actions/locations'
import PanelLayout from '@/app/(panel)/layout'
import GuideCardPage from '@/app/(panel)/guides/[id]/page'
import LocationCardPage from '@/app/(panel)/guides/locations/[id]/page'
import LocationsPage from '@/app/(panel)/guides/locations/page'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026', id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }

let guideAccount: RoleTestUser
let fx: Awaited<ReturnType<typeof createLocationFixtures>>
let guide: TestGuide
let placeId = ''
let valueId = ''

beforeAll(async () => { guideAccount = await createRoleTestUser('guide') })
afterAll(async () => { await guideAccount.remove() })
beforeEach(async () => {
  jar.clear()
  vi.clearAllMocks()
  fx = await createLocationFixtures()
  placeId = await fx.place('Access lake')
  guide = await createTestGuide('FA-A.17 access guide')
  valueId = (await proposeLocationField({ locationId: placeId, key: 'pitfalls', value: 'Wind', source: { ref: 'm1', quote: 'Access lake: wind' } }))!
})
afterEach(async () => {
  fx.remove()
  await guide.remove()
})

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}
const card = (id: string) => LocationCardPage({ params: Promise.resolve({ id }) })

/** One valid call of every action the module exports; a new action without a line here fails the type check. */
const calls: Record<keyof typeof actions, () => Promise<unknown>> = {
  addLocation:              () => actions.addLocation({ kind: 'place', countryId: fx.country.id, name: 'Second lake' }),
  addLocationValue:         () => actions.addLocationValue({ locationId: placeId, key: 'season_opens', text: '10-01' }),
  decideLocationValue:      () => actions.decideLocationValue({ locationId: placeId, key: 'pitfalls', valueId, decision: { kind: 'confirm' } }),
  saveLocationGuides:       () => actions.saveLocationGuides({ locationId: placeId, guides: [guide.id], expected: [] }),
  extractForLocation:       () => actions.extractForLocation({ locationId: placeId }),
  readLocationConversation: () => actions.readLocationConversation({ locationId: placeId, messageId: valueId }),
  hideLocationFromList:     () => actions.hideLocationFromList({ locationId: placeId, places: [] }),
}
const mine = async () => {
  const db = createServiceClient()
  const { data: locations } = await db.from('locations').select('*').or(`id.eq.${fx.country.id},parent_id.eq.${fx.country.id}`).order('id')
  const ids = (locations ?? []).map(l => l.id)
  const [values, guides, runs] = await Promise.all([
    db.from('location_field_values').select('*').in('location_id', ids).order('id'),
    db.from('location_guides').select('*').in('location_id', ids).order('rank'),
    db.from('location_fact_runs').select('*').in('location_id', ids).order('id'),
  ])
  return { locations, values: values.data, guides: guides.data, runs: runs.data }
}

describe.each([['a guide', () => guideAccount], ['an angler', () => ANGLER]])('RED: %s account', (_role, account) => {
  it('on the list and on a card gets "No access", and no data is queried', async () => {
    await signInAs(account())
    for (const page of [await LocationsPage({}), await card(placeId)]) {
      expect(renderToStaticMarkup(page)).toBe('')
      expect(renderToStaticMarkup(await PanelLayout({ children: page }))).toContain('No access')
    }
    expect(listLocations).not.toHaveBeenCalled()
    expect(readLocationCard).not.toHaveBeenCalled()
  })

  it.each(Object.keys(calls) as (keyof typeof calls)[])('%s is refused and writes nothing; so it is without a session', async (name) => {
    const before = await mine()
    await expect(calls[name]()).rejects.toThrow('Not authenticated')
    await signInAs(account())
    await expect(calls[name]()).rejects.toThrow('staff role required')
    expect(await mine()).toEqual(before)
    expect(model.ask).not.toHaveBeenCalled()
  })
})

describe.each([['staff', STAFF], ['admin', ADMIN]])('%s', (_role, account) => {
  it('saves with every action, as that person', async () => {
    await signInAs(account)
    expect(await calls.addLocation()).toEqual({ ok: true, locationId: expect.any(String) })
    for (const name of ['addLocationValue', 'decideLocationValue', 'saveLocationGuides'] as const) expect(await calls[name](), name).toEqual({ ok: true })
    expect(await calls.extractForLocation()).toEqual({ ok: true, complete: true, note: 'Nothing found about this location in conversations with guides.' })
    expect(await calls.readLocationConversation()).toBeNull()

    const { locations, values, guides, runs } = await mine()
    expect(locations?.find(l => l.name === 'Second lake')?.created_by).toBe(account.id)
    expect(values?.map(v => [v.state, v.decided_by])).toEqual(Array(2).fill(['confirmed', account.id]))
    expect(guides).toMatchObject([{ guide_id: guide.id, rank: 1 }])
    expect(runs).toMatchObject([{ started_by: account.id, status: 'done', messages_found: 0 }])
    expect(await calls.hideLocationFromList()).toEqual({ ok: true })
    expect((await mine()).locations?.find(l => l.id === placeId)?.hidden_by).toBe(account.id)
  })
})

describe('the screens, as staff', () => {
  beforeEach(() => signInAs(STAFF))
  const html = async (page: Promise<Parameters<typeof renderToStaticMarkup>[0]>) => renderToStaticMarkup(await page)
  const row = (markup: string, field: string) => markup.split(`data-field="${field}"`)[1].split('data-field="')[0]

  it('the list: a country, its place with its first choice, and the counts', async () => {
    await setLocationGuides({ locationId: placeId, guides: [guide.id], expected: [], actorId: STAFF.id })
    const list = await html(LocationsPage({}))
    expect(list).toContain(fx.country.name)
    expect(list).toContain(`first: ${guide.name}`)
    expect(list).toContain('0/16 ✓')
    expect(list).toContain('1 to confirm')
  })

  it('a place shows its country\'s confirmed value in grey, with where it comes from, until it has its own', async () => {
    await addLocationField({ locationId: fx.country.id, key: 'licence_buyer', value: 'The client', actorId: STAFF.id })
    const before = row(await html(card(placeId)), 'licence_buyer')
    expect(before).toMatch(/data-inherited[^>]*text-muted/)
    expect(before).toContain('The client')
    expect(before).toContain(`from ${fx.country.name}`)
    await addLocationField({ locationId: placeId, key: 'licence_buyer', value: 'The guide', actorId: STAFF.id })
    const after = row(await html(card(placeId)), 'licence_buyer')
    expect(after).toContain('The guide')
    expect(after).not.toContain('data-inherited')
  })

  it('a proposal stands with its quote; an empty card says so; text is never HTML', async () => {
    const markup = await html(card(placeId))
    expect(row(markup, 'pitfalls')).toContain('«Access lake: wind»')
    expect(markup).not.toContain('No data yet')
    const empty = await fx.place('<b>Empty lake</b>')
    const other = await html(card(empty))
    expect(other).toContain('No data yet.')
    expect(other).toContain('Never run')
    expect(other).not.toContain('<b>Empty')
  })

  it('a run that found more than it reads: the card says that older messages were not read', async () => {
    const run = async (messagesFound: number) => {
      const id = await startLocationRun(placeId, STAFF.id)
      await finishLocationRun(id, { status: 'done', model: null, messagesFound, messagesRead: Math.min(messagesFound, LOCATION_MESSAGES_PER_RUN), proposalsWritten: 0, proposalsDropped: 0, inputTokens: 0, outputTokens: 0, costMicros: 0 })
      return html(card(placeId))
    }
    expect(await run(LOCATION_MESSAGES_PER_RUN + 1)).toMatch(/Last run \d\d\.\d\d · older messages were not read/)
    expect(await run(LOCATION_MESSAGES_PER_RUN)).not.toContain('older messages')
  })

  it('the guide card says where the guide is the first choice, and nothing else sets it there', async () => {
    await setLocationGuides({ locationId: placeId, guides: [guide.id], expected: [], actorId: STAFF.id })
    const markup = await html(GuideCardPage({ params: Promise.resolve({ id: guide.id }) }))
    const shown = markup.split('data-guide-locations')[1].split('</section>')[0]
    expect(shown).toContain('Access lake')
    expect(shown).toContain('first choice')
    expect(shown).not.toContain('<button')
  })

  it('RED: a decision that came second is refused and says so; so is a stale list of guides or places', async () => {
    await calls.decideLocationValue()
    expect(await calls.decideLocationValue()).toMatchObject({ ok: false, reason: 'stale', message: expect.stringContaining('Someone else decided') })
    await calls.saveLocationGuides()
    expect(await calls.saveLocationGuides()).toMatchObject({ ok: false, reason: 'stale' })
    expect(await actions.hideLocationFromList({ locationId: fx.country.id, places: [] })).toMatchObject({ ok: false, reason: 'stale' })
  })

  it('RED: malformed input is refused before the data layer', async () => {
    const before = await mine()
    const inputs: [(input: unknown) => Promise<unknown>, unknown][] = [
      [actions.addLocation, { kind: 'country', name: 'Atlantis' }],
      [actions.addLocation, { kind: 'place', countryId: fx.country.id, name: '  ' }],
      [actions.addLocation, { kind: 'place', countryId: fx.country.id, name: 'access LAKE' }],
      [actions.addLocationValue, { locationId: placeId, key: 'price', text: '1320' }],
      [actions.addLocationValue, { locationId: placeId, key: 'season_opens', text: '13-45' }],
      [actions.decideLocationValue, { locationId: placeId, key: 'pitfalls', valueId, decision: { kind: 'delete' } }],
      [actions.saveLocationGuides, { locationId: placeId, guides: [guide.id, guide.id], expected: [] }],
      [actions.hideLocationFromList, null],
    ]
    for (const [action, input] of inputs) expect(await action(input), JSON.stringify(input)).toMatchObject({ ok: false })
    expect(await mine()).toEqual(before)
  })

  it.each(['not-a-uuid', 'a1100000-0000-4000-8000-0000000000ff'])('an address without a location (%s) is "not found"', async (id) => {
    await expect(card(id)).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
  })
})
