import { describe, expect, it } from 'vitest'
import { clashGroups, readAreaShape } from './area'

it('a shape is rounded to about 10 cm and stays closed', () => {
  const read = readAreaShape({ type: 'MultiPolygon', coordinates: [[[[1.123456789, 2], [3, 2], [3, 4.987654321], [1.123456789, 2]]]] })
  expect(read).toEqual({ ok: true, value: { type: 'MultiPolygon', coordinates: [[[[1.123457, 2], [3, 2], [3, 4.987654], [1.123457, 2]]]] } })
})

describe('clashGroups', () => {
  const entry = (id: string, name: string, validFrom: string | null, validTo: string | null, areaId: string | null = null) =>
    ({ id, name, areaId, currency: 'NZD', validFrom, validTo, prices: [] })

  it('leaves out prices that can move, and puts those with a common opponent into one question', () => {
    const always = entry('always', 'Full day', null, null)
    const half = entry('half', 'half day', '2027-01-01', null)
    const summer = entry('summer', 'full DAY', '2026-12-01', '2027-02-28', 'lake')
    const winter = entry('winter', 'Full day', '2027-06-01', '2027-08-31', 'lake')
    const halfHere = entry('half-here', 'Half day', null, '2027-01-01', 'lake')
    const free = entry('free', 'Half day', null, '2026-06-30', 'lake')
    expect(clashGroups([summer, winter, halfHere, free], [always, half])).toEqual([
      { moved: [summer, winter], current: [always] },
      { moved: [halfHere], current: [half] },
    ])
  })
})
