import { describe, expect, it } from 'vitest'
import { formatTripDates, formatTripWindow } from './dates'

const days = (from: string, count: number) =>
  Array.from({ length: count }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10))

describe('formatTripDates', () => {
  it.each([
    [['2027-01-12'], '12 January 2027'],
    [days('2027-03-22', 5), '22–26 March 2027'],
    [days('2027-03-30', 4), '30 March – 2 April 2027'],
    [days('2026-12-30', 4), '30 December 2026 – 2 January 2027'],
    [['2027-01-12', ...days('2027-03-22', 5)], '12 January, 22–26 March 2027'],
    [['2026-12-12', '2027-03-22'], '12 December 2026, 22 March 2027'],
    [['2027-05-16', '2027-05-15', '2027-05-15'], '15–16 May 2027'],
    [[], ''],
    [['', '  '], ''],
  ])('%j → %s', (dates, expected) => {
    expect(formatTripDates(dates)).toBe(expected)
  })

  it('shows free text as written, on one line', () => {
    expect(formatTripDates(['10–13 Aug 2026'])).toBe('10–13 Aug 2026')
    expect(formatTripDates(['2027-02-30'])).toBe('2027-02-30')
    expect(formatTripDates(['mid\nJuly', 'or August'])).toBe('mid July, or August')
  })
})

describe('formatTripWindow', () => {
  it('is the same for one or two ranges', () => {
    expect(formatTripWindow(days('2027-03-22', 5))).toBe('22–26 March 2027')
    expect(formatTripWindow(['2027-01-12', '2027-03-22'])).toBe('12 January, 22 March 2027')
    expect(formatTripWindow([])).toBe('')
  })

  it('is the first day to the last for three ranges or more', () => {
    expect(formatTripWindow(['2027-01-12', '2027-02-03', '2027-02-20'])).toBe('12 January – 20 February 2027')
    expect(formatTripWindow(['2026-12-12', '2027-02-03', '2027-02-20'])).toBe('12 December 2026 – 20 February 2027')
  })
})
