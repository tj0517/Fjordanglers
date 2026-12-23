import { describe, expect, it } from 'vitest'
import { addDays, compareTrips, dueToday, initialsOf, isOnCarePage, isTripOver, prefillDates, type CareState } from './care'

const TODAY = '2027-03-10'
const NONE = { cared: false, before_30: false, before_7: false, after_trip: false }
const paid = (over: Partial<CareState> = {}): CareState => ({ status: 'paid', predatesCare: false, dates: null, noDates: false, done: NONE, ...over })
const dated = (start: string, end = start) => ({ start, end })

describe('prefillDates', () => {
  it('earliest and latest ISO date; one gives both; none or junk gives null', () => {
    expect(prefillDates(['2027-06-14', 'mid June', '2027-06-10', '2027-06-12'])).toEqual(dated('2027-06-10', '2027-06-14'))
    expect(prefillDates(['2027-06-14'])).toEqual(dated('2027-06-14'))
    expect(prefillDates(['June', '2027-02-30', ''])).toBeNull()
    expect(prefillDates(null)).toBeNull()
  })
})

describe('dueToday', () => {
  it('a paid trip without confirmed dates: confirm the dates and "zaopiekowane", nothing date-based', () => {
    expect(dueToday(paid(), TODAY)).toEqual(['confirm_dates', 'cared'])
  })

  it('30 days before the start the 30-day contact is due, not the 7-day one', () => {
    expect(dueToday(paid({ dates: dated(addDays(TODAY, 30), addDays(TODAY, 35)) }), TODAY)).toEqual(['cared', 'before_30'])
    expect(dueToday(paid({ dates: dated(addDays(TODAY, 31)) }), TODAY)).toEqual(['cared'])
  })

  it('paid less than 30 days before: the 30-day contact at once; overdue contacts stay', () => {
    expect(dueToday(paid({ dates: dated(addDays(TODAY, 5)) }), TODAY)).toEqual(['cared', 'before_30', 'before_7'])
    expect(dueToday(paid({ dates: dated(addDays(TODAY, -10), addDays(TODAY, -2)) }), TODAY))
      .toEqual(['cared', 'before_30', 'before_7', 'after_trip'])
  })

  it('"po wyjeździe" from the day after the end, not on the last day', () => {
    expect(dueToday(paid({ dates: dated(addDays(TODAY, -3), TODAY), done: { ...NONE, cared: true, before_30: true, before_7: true } }), TODAY)).toEqual([])
    expect(dueToday(paid({ dates: dated(addDays(TODAY, -3), addDays(TODAY, -1)), done: { ...NONE, cared: true, before_30: true, before_7: true } }), TODAY)).toEqual(['after_trip'])
  })

  it('a ticked contact is not due', () => {
    expect(dueToday(paid({ dates: dated(addDays(TODAY, 5)), done: { ...NONE, cared: true, before_30: true } }), TODAY)).toEqual(['before_7'])
  })

  it('completed: on the page until "po wyjeździe" is ticked, never asks for dates; old Completed are off it', () => {
    const over = { status: 'completed', dates: dated('2027-03-01', '2027-03-05') }
    expect(dueToday(paid({ ...over, done: { ...NONE, cared: true, before_30: true, before_7: true } }), TODAY)).toEqual(['after_trip'])
    expect(isOnCarePage(paid({ ...over, done: { ...NONE, after_trip: true } }))).toBe(false)
    expect(dueToday(paid({ status: 'completed', predatesCare: true }), TODAY)).toEqual([])
    // Moved to Completed by hand before the dates were confirmed: it can still get them, and leave the page.
    expect(dueToday(paid({ status: 'completed', done: { ...NONE, cared: true } }), TODAY)).toEqual(['confirm_dates'])
    expect(dueToday(paid({ status: 'cancelled' }), TODAY)).toEqual([])
  })

  it('the old handed_over status counts as paid', () => {
    expect(dueToday(paid({ status: 'handed_over' }), TODAY)).toEqual(['confirm_dates', 'cared'])
  })
})

describe('compareTrips', () => {
  it('unconfirmed on top by the client\'s earliest date, undated last among them; then confirmed by start', () => {
    const trips = [
      { id: 'c1', dates: dated('2027-04-01'), prefill: null },
      { id: 'u-none', dates: null, prefill: null },
      { id: 'c0', dates: dated('2027-03-20'), prefill: dated('2027-01-01') },
      { id: 'u2', dates: null, prefill: dated('2027-08-01') },
      { id: 'u1', dates: null, prefill: dated('2027-05-01') },
    ]
    expect(trips.sort(compareTrips).map(t => t.id)).toEqual(['u1', 'u2', 'u-none', 'c0', 'c1'])
  })
})

describe('isTripOver', () => {
  it('only paid with a confirmed end before today', () => {
    expect(isTripOver({ status: 'paid', dates: dated('2027-03-01', '2027-03-09') }, TODAY)).toBe(true)
    expect(isTripOver({ status: 'paid', dates: dated('2027-03-01', TODAY) }, TODAY)).toBe(false)
    expect(isTripOver({ status: 'paid', dates: null }, TODAY)).toBe(false)
    expect(isTripOver({ status: 'completed', dates: dated('2027-03-01', '2027-03-02') }, TODAY)).toBe(false)
  })
})

describe('initialsOf', () => {
  it('initials of a name; the first letter of an e-mail; "?" for nobody', () => {
    expect(initialsOf('Krzysztof Nowak')).toBe('KN')
    expect(initialsOf('Adam Seed (admin)')).toBe('AS')
    expect(initialsOf('Łukasz Ąbc')).toBe('ŁĄ')
    expect(initialsOf('staff@seed.test')).toBe('S')
    expect(initialsOf(undefined)).toBe('?')
  })
})
