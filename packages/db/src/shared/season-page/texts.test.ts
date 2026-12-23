/**
 * The texts of /2027 (FA-7.20): what the migration seeds must be a page, and a text that would break the
 * page is refused at its field.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkSeasonPageTexts, crewOfferOpen, lightsOn, seasonMonths } from './texts'

const migration = readFileSync(join(import.meta.dirname, '../../../../../supabase/migrations/20261222180000_fa_7_20_season_page.sql'), 'utf8')
const seed: Record<string, string> = JSON.parse(migration.split('$t$')[1] ?? '')

const errorsOf = (change: Record<string, unknown>) => {
  const checked = checkSeasonPageTexts({ ...seed, ...change })
  return checked.ok ? {} : checked.errors
}
const seeded = () => {
  const checked = checkSeasonPageTexts(seed)
  if (!checked.ok) throw new Error(JSON.stringify(checked.errors))
  return checked.texts
}

describe('checkSeasonPageTexts', () => {
  it('takes the seed of the migration as it is, with no key left over and no lights', () => {
    expect(seeded()).toEqual({ ...seed, lightsLastDay: '' })
  })

  it.each([
    ['heroTitle', ''],
    ['heroButton', 'two\nlines'],
    ['metaTitle', 'x'.repeat(71)],
    ['crewLastDay', '2027-02-30'],
    ['lightsLastDay', '6 January'],
    ['newMonths', '4,13'],
    ['july', 'Atlantic salmon, Iceland'],
    ['july', 'Atlantic salmon | '],
    ['signHeading', 7],
  ])('refuses %s = %j', (key, value) => {
    expect(Object.keys(errorsOf({ [key]: value }))).toEqual([key])
  })

  it('refuses what is not an object, and lets the months of new locations be empty', () => {
    expect(checkSeasonPageTexts(null).ok).toBe(false)
    expect(errorsOf({ newMonths: '' })).toEqual({})
  })
})

describe('what the page draws', () => {
  it('links a row to its one hub, or to all trips when it names several places', () => {
    const [january, february] = seasonMonths(seeded())
    expect(january.rows.map(row => row.href)).toEqual(['/patagonia', '/new-zealand', '/patagonia'])
    expect(february.rows[0]).toEqual({ species: 'Brown trout', places: 'New Zealand, Patagonia', href: '/trips' })
  })

  it('shows new locations from April to October', () => {
    expect(seasonMonths(seeded()).filter(month => month.isNew).map(month => month.name))
      .toEqual(['April', 'May', 'June', 'July', 'August', 'September', 'October'])
  })

  it('keeps the crew offer to the end of its last day in Poland', () => {
    const offer = { crewLastDay: '2027-03-31' }
    expect(crewOfferOpen(offer, new Date('2027-03-31T21:59:00Z'))).toBe(true)
    expect(crewOfferOpen(offer, new Date('2027-03-31T22:01:00Z'))).toBe(false)
  })
  it('keeps the lights on to the end of their last day in Poland, and off when there is no day', () => {
    expect(lightsOn({ lightsLastDay: '2027-01-06' }, new Date('2027-01-06T22:59:00Z'))).toBe(true)
    expect(lightsOn({ lightsLastDay: '2027-01-06' }, new Date('2027-01-06T23:01:00Z'))).toBe(false)
    expect(lightsOn({ lightsLastDay: '' })).toBe(false)
  })
})
