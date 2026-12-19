import { describe, expect, it } from 'vitest'
import { GUIDE_FIELDS, GUIDE_FIELD_KEYS, checkFieldValue, isGuideFieldKey } from './fields'

describe('guide field catalog (FA-A.10)', () => {
  it('has the agreed groups, hard fields first, descriptive ones as text', () => {
    const perGroup: Record<string, number> = {}
    for (const key of GUIDE_FIELD_KEYS) perGroup[GUIDE_FIELDS[key].group] = (perGroup[GUIDE_FIELDS[key].group] ?? 0) + 1
    expect(perGroup).toEqual({
      who: 6, cooperation: 2, contact: 3, agreement: 7, settlement: 3, scope: 3, licence: 3, pickup: 3, season: 3, description: 11,
    })
    for (const key of GUIDE_FIELD_KEYS) {
      const field = GUIDE_FIELDS[key]
      expect(field.kind === 'descriptive', key).toBe(field.group === 'description')
      if (field.kind === 'descriptive') expect(field.type, key).toBe('text')
    }
  })

  it('keys fit the database check, and the old settlement fields are not there', () => {
    for (const key of GUIDE_FIELD_KEYS) expect(key).toMatch(/^[a-z][a-z0-9_]*$/)
    for (const key of ['pricing_model', 'settlement_model', 'commission_rate', 'net_rate', 'toString']) expect(isGuideFieldKey(key)).toBe(false)
  })

  it.each([
    ['base', '  Taupō ', 'Taupō'],
    ['languages', [' English', 'Spanish', 'English', ''], ['English', 'Spanish']],
    ['country', 'New Zealand', 'New Zealand'],
    ['max_anglers', 3, 3],
    ['agreement_date', '2026-12-18', '2026-12-18'],
    ['season_opens', '11-01', '11-01'],
    ['season_closes', '02-29', '02-29'],
  ] as const)('%s accepts %j', (key, value, stored) => {
    expect(checkFieldValue(key, value)).toEqual({ ok: true, value: stored })
  })

  it.each([
    ['base', '   '],
    ['base', 5],
    ['base', null],
    ['languages', []],
    ['languages', 'English'],
    ['country', 'Atlantis'],
    ['cooperation_status', 'verified'],
    ['agreement_status', 'Accepted'],
    ['max_anglers', 0],
    ['max_anglers', 2.5],
    ['max_anglers', '3'],
    ['agreement_date', '2026-02-30'],
    ['agreement_date', '11-01'],
    ['season_opens', '2026-11-01'],
    ['season_opens', '13-01'],
  ] as const)('%s refuses %j', (key, value) => {
    expect(checkFieldValue(key, value).ok).toBe(false)
  })
})
