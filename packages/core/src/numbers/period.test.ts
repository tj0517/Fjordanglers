import { describe, expect, it } from 'vitest'
import { resolvePeriod } from './period'

const TODAY = '2026-12-28'

describe('resolvePeriod', () => {
  it.each([
    ['today',           '2026-12-28', '2026-12-28', '2026-12-27', '2026-12-27'],
    ['last_7_days',     '2026-12-22', '2026-12-28', '2026-12-15', '2026-12-21'],
    // The approved screen: "Last 4 weeks 1 XII – 28 XII vs 3 XI – 30 XI".
    ['last_4_weeks',    '2026-12-01', '2026-12-28', '2026-11-03', '2026-11-30'],
    ['last_3_months',   '2026-09-29', '2026-12-28', '2026-06-30', '2026-09-28'],
    ['last_12_months',  '2025-12-29', '2026-12-28', '2024-12-29', '2025-12-28'],
    ['month_to_date',   '2026-12-01', '2026-12-28', '2026-11-03', '2026-11-30'],
    ['quarter_to_date', '2026-10-01', '2026-12-28', '2026-07-04', '2026-09-30'],
    ['year_to_date',    '2026-01-01', '2026-12-28', '2025-01-04', '2025-12-31'],
  ])('%s: %s – %s, before it %s – %s (the same number of days)', (period, from, to, prevFrom, prevTo) => {
    expect(resolvePeriod({ period }, TODAY)).toEqual({ key: period, from, to, previous: { from: prevFrom, to: prevTo } })
  })

  it('All time has no start and nothing to compare with', () => {
    expect(resolvePeriod({ period: 'all_time' }, TODAY)).toEqual({ key: 'all_time', from: null, to: TODAY, previous: null })
  })

  it('a custom range wins over a preset, and the period before it is as long', () => {
    expect(resolvePeriod({ period: 'today', from: '2020-03-01', to: '2020-03-31' }, TODAY))
      .toEqual({ key: 'custom', from: '2020-03-01', to: '2020-03-31', previous: { from: '2020-01-30', to: '2020-02-29' } })
  })

  it('a month that is shorter keeps its last day', () => {
    expect(resolvePeriod({ period: 'last_3_months' }, '2026-05-31')).toMatchObject({ from: '2026-03-01', to: '2026-05-31' })
  })

  it.each([
    [{}],
    [{ period: 'last_2_days' }],
    [{ from: '2026-02-30', to: '2026-03-01' }],
    [{ from: '2026-03-02', to: '2026-03-01' }],
    [{ from: '2026-03-01' }],
    [{ from: 'x', to: 'y' }],
  ])('RED: %j falls back to Last 4 weeks', (input) => {
    expect(resolvePeriod(input, TODAY)).toMatchObject({ key: 'last_4_weeks', from: '2026-12-01', to: TODAY })
  })
})
