/**
 * FA-A.17 — locations against the real local database: what a person decides and who is written down for
 * it, what a place takes from its country, the client price from the guides' price lists, and hiding.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServiceClient } from '../server'
import { createTestGuide, type TestGuide } from '../testing/guide-facts'
import { TEST_STAFF, createLocationFixtures } from '../testing/locations'
import { listLocations, readLocationCard, readLocationNames, readLocationSource, readLocationsOfGuide } from './read'
import { addLocationField, createLocation, decideLocationField, hideLocation, proposeLocationField, setLocationGuides } from './write'

const actorId = TEST_STAFF
let fx: Awaited<ReturnType<typeof createLocationFixtures>>
let place = ''
let guides: TestGuide[] = []
beforeEach(async () => {
  fx = await createLocationFixtures()
  place = await fx.place('Test lake')
  guides = []
})
afterEach(async () => {
  fx.remove()
  await Promise.all(guides.map(g => g.remove()))
})

const guide = async (name: string) => {
  const made = await createTestGuide(name)
  guides.push(made)
  return made
}
const card = async (id = place) => {
  const found = await readLocationCard(id)
  if (found == null) throw new Error('no card')
  return found
}
let message = 0
const propose = async (value: string, locationId = place, quote = `Test lake: ${value}`) => {
  const id = await proposeLocationField({ locationId, key: 'pitfalls', value, source: { ref: `m${++message}`, quote } })
  if (id == null) throw new Error('nothing proposed')
  return id
}
const decide = (valueId: string, decision: Parameters<typeof decideLocationField>[0]['decision'], locationId = place) =>
  decideLocationField({ locationId, valueId, decision, actorId })

describe('a person decides, and is written down', () => {
  it('propose → confirm', async () => {
    const id = await propose('Wind')
    expect(fx.auditOf(id)).toEqual(['INSERT -'])
    expect((await card()).fields.pitfalls).toMatchObject({ confirmed: null, proposed: [{ id, value: 'Wind', sourceKind: 'conversation' }] })
    await decide(id, { kind: 'confirm' })
    expect((await card()).fields.pitfalls).toMatchObject({ confirmed: { id, value: 'Wind', decidedBy: actorId }, proposed: [] })
    expect(fx.auditOf(id)).toEqual(['INSERT -', `UPDATE ${actorId}`])
  })

  it('correct: the person\'s own value is confirmed instead', async () => {
    const id = await propose('Wnd')
    await decide(id, { kind: 'correct', value: 'Wind' })
    const { confirmed, proposed } = (await card()).fields.pitfalls
    expect(confirmed).toMatchObject({ value: 'Wind', sourceKind: 'person', decidedBy: actorId })
    expect(proposed).toEqual([])
    expect(fx.auditOf(confirmed!.id).join()).toContain(actorId)
    expect(fx.auditOf(id).at(-1)).toBe(`UPDATE ${actorId}`)
  })

  it('reject, withdraw, and a typed value', async () => {
    const rejected = await propose('Bears')
    await decide(rejected, { kind: 'reject' })
    expect(fx.auditOf(rejected).at(-1)).toBe(`UPDATE ${actorId}`)

    const typed = await addLocationField({ locationId: place, key: 'pitfalls', value: ' Wind ', actorId })
    expect((await card()).fields.pitfalls.confirmed).toMatchObject({ id: typed, value: 'Wind', sourceKind: 'person' })
    expect(fx.auditOf(typed).every(row => row.endsWith(actorId))).toBe(true)
    await decide(typed, { kind: 'withdraw' })
    expect((await card()).fields.pitfalls.confirmed).toBeNull()
    expect(fx.auditOf(typed).at(-1)).toBe(`UPDATE ${actorId}`)
  })

  it('RED: a decision on a value already decided is refused, and so is a value of another location', async () => {
    const id = await propose('Wind')
    await decide(id, { kind: 'reject' })
    for (const kind of ['confirm', 'reject', 'withdraw'] as const) await expect(decide(id, { kind })).rejects.toMatchObject({ code: 'already_decided' })
    const other = await propose('Rain')
    await expect(decide(other, { kind: 'confirm' }, fx.country.id)).rejects.toMatchObject({ code: 'not_found' })
    await expect(addLocationField({ locationId: place, key: 'season_opens', value: '13-40', actorId })).rejects.toMatchObject({ code: 'invalid' })
  })

  it('a proposal that differs from the confirmed value waits beside it; several wait side by side', async () => {
    await addLocationField({ locationId: place, key: 'pitfalls', value: 'Wind', actorId })
    await propose('Rain')
    await propose('Snow')
    const { confirmed, proposed } = (await card()).fields.pitfalls
    expect(confirmed?.value).toBe('Wind')
    expect(proposed.map(p => p.value)).toEqual(['Rain', 'Snow'])
  })
})

describe('what a place takes from its country', () => {
  it('its confirmed value, never a proposed one; the own value wins; withdrawing it brings the country\'s back', async () => {
    const waiting = await propose('Wind', fx.country.id)
    expect((await card()).inherited).toEqual({})
    await decide(waiting, { kind: 'confirm' }, fx.country.id)
    expect((await card()).inherited.pitfalls).toMatchObject({ value: 'Wind' })
    expect((await card()).fields.pitfalls.confirmed).toBeNull()

    const own = await addLocationField({ locationId: place, key: 'pitfalls', value: 'Snow', actorId })
    expect((await card()).inherited.pitfalls).toBeUndefined()
    expect((await card()).fields.pitfalls.confirmed?.value).toBe('Snow')
    await decide(own, { kind: 'withdraw' })
    expect((await card()).inherited.pitfalls).toMatchObject({ value: 'Wind' })
  })

  it('the counter of the list ignores it', async () => {
    await addLocationField({ locationId: fx.country.id, key: 'pitfalls', value: 'Wind', actorId })
    await propose('Rain')
    const country = (await listLocations()).find(c => c.id === fx.country.id)
    expect(country).toMatchObject({ confirmed: 1, waiting: 0, places: [{ id: place, confirmed: 0, waiting: 1, first: null }] })
  })
})

describe('guides and the client price', () => {
  const priced = (g: TestGuide, priceCents: number, over: object = {}) =>
    g.proposePrice({ name: 'Full day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents }], ...over })

  it('the first choice shows on the list and on the guide\'s card; a hidden location does not', async () => {
    const [josh, andy] = [await guide('FA-A.17 Josh'), await guide('FA-A.17 Andy')]
    await setLocationGuides({ locationId: place, guides: [josh.id, andy.id], expected: [], actorId })
    expect((await card()).guides).toEqual([{ id: josh.id, name: josh.name, rank: 1 }, { id: andy.id, name: andy.name, rank: 2 }])
    expect((await listLocations()).find(c => c.id === fx.country.id)?.places[0].first).toBe(josh.name)
    expect(await readLocationsOfGuide(andy.id)).toEqual([{ id: place, name: 'Test lake', country: fx.country.name, rank: 2 }])
    await expect(setLocationGuides({ locationId: place, guides: [], expected: [andy.id], actorId })).rejects.toMatchObject({ code: 'already_decided' })
    await hideLocation({ locationId: place, places: [], actorId })
    expect(await readLocationsOfGuide(andy.id)).toEqual([])
  })

  it('from confirmed prices only; a country counts its places\' guides, a place only its own', async () => {
    const [josh, mia] = [await guide('FA-A.17 Josh'), await guide('FA-A.17 Mia')]
    await setLocationGuides({ locationId: place, guides: [josh.id], expected: [], actorId })
    await setLocationGuides({ locationId: fx.country.id, guides: [mia.id], expected: [], actorId })
    const entry = await priced(josh, 110_000)
    expect((await card()).prices).toEqual([])
    await josh.confirmPrice(entry, actorId)
    await mia.confirmPrice(await priced(mia, 130_000), actorId)
    await mia.confirmPrice(await priced(mia, 500_000, { name: 'Old', validTo: '2020-01-01' }), actorId)

    expect((await card()).prices).toMatchObject([{ name: 'Full day', currency: 'NZD', anglers: 2, fromCents: 132_000, toCents: 132_000 }])
    expect((await card(fx.country.id)).prices).toMatchObject([{ name: 'Full day', fromCents: 132_000, toCents: 156_000 }])
  })
})

describe('adding and hiding', () => {
  it('RED: a place already on the list; it is free again once hidden', async () => {
    const again = () => createLocation({ name: 'test LAKE', countryId: fx.country.id, actorId })
    await expect(again()).rejects.toMatchObject({ code: 'name_taken' })
    await hideLocation({ locationId: place, places: [], actorId })
    expect(await readLocationCard(place)).toBeNull()
    expect(await readLocationNames(place)).toBeNull()
    expect(await again()).not.toBe(place)
  })

  it('a country takes its places with it, and only those the person was told about; the history stays', async () => {
    const value = await addLocationField({ locationId: place, key: 'pitfalls', value: 'Wind', actorId })
    await expect(hideLocation({ locationId: fx.country.id, places: [], actorId })).rejects.toMatchObject({ code: 'already_decided' })
    await hideLocation({ locationId: fx.country.id, places: [place], actorId })
    expect((await listLocations()).some(c => c.id === fx.country.id)).toBe(false)
    const { data } = await createServiceClient().from('location_field_values').select('state').eq('id', value).single()
    expect(data?.state).toBe('confirmed')
    expect(fx.auditOf(place).at(-1)).toBe(`UPDATE ${actorId}`)
  })
})

it('RED: a conversation opens only from a message quoted on this card', async () => {
  expect(await readLocationSource(place, 'a1700000-0000-4000-8000-0000000000ff')).toBeNull()
})
