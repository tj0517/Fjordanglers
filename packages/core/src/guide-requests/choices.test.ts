/** FA-A.17 — the order of guides in "Ask guide", against the real local database. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hideLocation, setLocationGuides } from '@fa/db/locations/write'
import { createServiceClient } from '@fa/db/server'
import { createTestGuide, type TestGuide } from '@fa/db/testing/guide-facts'
import { TEST_STAFF, createLocationFixtures } from '@fa/db/testing/locations'
import { readGuideRequestChoices } from './choices'

const db = createServiceClient()
let fx: Awaited<ReturnType<typeof createLocationFixtures>>
let tag = ''
const guides: Record<'placeFirst' | 'placeBackup' | 'country' | 'otherPlace' | 'none', TestGuide> = {} as never
const inquiries: string[] = []
let [lake, ford] = ['', '']

beforeEach(async () => {
  fx = await createLocationFixtures()
  tag = Math.random().toString(36).slice(2, 8)
  ;[lake, ford] = [await fx.place(`Lakē ${tag}`), await fx.place(`Ford ${tag}`)]
  // Named against the alphabet: only the rule can put them in order.
  for (const [i, key] of (['none', 'otherPlace', 'country', 'placeBackup', 'placeFirst'] as const).entries()) {
    guides[key] = await createTestGuide(`${'ABCDE'[i]} ${key} ${tag}`)
  }
  const set = (locationId: string, ...who: TestGuide[]) =>
    setLocationGuides({ locationId, guides: who.map(g => g.id), expected: [], actorId: TEST_STAFF })
  await set(lake, guides.placeFirst, guides.placeBackup)
  await set(ford, guides.otherPlace, guides.placeFirst)
  await set(fx.country.id, guides.country, guides.placeBackup)
})
afterEach(async () => {
  await db.from('inquiries').delete().in('id', inquiries.splice(0))
  fx.remove()
  await Promise.all(Object.values(guides).map(g => g.remove()))
})

async function choicesFor(location: string | null, country: string | null) {
  const { data, error } = await db.from('inquiries')
    .insert({ angler_name: 'Test', angler_email: `${tag}@client.test`, trip_country: country }).select('id').single()
  if (error != null) throw new Error(error.message)
  inquiries.push(data.id)
  if (location != null) {
    const { error: failed } = await db.from('inquiry_ai_summaries').upsert({ inquiry_id: data.id, trip_location: location }, { onConflict: 'inquiry_id' })
    if (failed != null) throw new Error(failed.message)
  }
  const choices = await readGuideRequestChoices(db, data.id)
  if (choices == null) throw new Error('no choices')
  const names = new Map(Object.entries(guides).map(([key, g]) => [g.id, key]))
  expect(new Set(choices.guides.map(g => g.id)).size).toBe(choices.guides.length)
  return { all: choices.guides, mine: choices.guides.filter(g => names.has(g.id)).map(g => `${g.group} ${names.get(g.id)}`) }
}

describe('Ask guide', () => {
  it('the place\'s first choice, its backups, the country\'s guides, its other places\' guides, the rest; each once', async () => {
    const { all, mine } = await choicesFor(`${fx.country.name}, Lake ${tag}`, null)
    expect(mine).toEqual(['place placeFirst', 'place placeBackup', 'country country', 'country otherPlace', 'other none'])
    expect(all[0]).toMatchObject({ id: guides.placeFirst.id, at: { location: `Lakē ${tag}`, rank: 1 } })
  })

  it('an inquiry that names only the country: its own guides, then those of its places', async () => {
    const { mine } = await choicesFor(null, fx.country.name)
    expect(mine).toEqual(['country country', 'country placeBackup', 'country otherPlace', 'country placeFirst', 'other none'])
  })

  it('RED: a hidden location has no effect', async () => {
    await hideLocation({ locationId: lake, places: [], actorId: TEST_STAFF })
    const { mine } = await choicesFor(`Lake ${tag}`, null)
    expect(mine.every(g => g.startsWith('other '))).toBe(true)
  })

  it('RED: the same place name in another country is another place', async () => {
    const elsewhere = await fx.anotherCountry()
    const { mine } = await choicesFor(`Lake ${tag}`, elsewhere.name)
    expect(mine.every(g => g.startsWith('other '))).toBe(true)
  })

  it('an inquiry that matches no location still lists every guide, by name', async () => {
    const { all, mine } = await choicesFor('Atlantis', null)
    expect(mine).toEqual(['other none', 'other otherPlace', 'other country', 'other placeBackup', 'other placeFirst'])
    const { count } = await db.from('guides').select('id', { count: 'exact', head: true })
    expect(all.length).toBeGreaterThanOrEqual(5)
    expect(count).toBeGreaterThanOrEqual(5)
  })
})
