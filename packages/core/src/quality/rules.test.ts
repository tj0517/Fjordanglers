/** Reviews, problems and guide results (FA-A.41) on exact, invented inputs. */
import { describe, expect, it } from 'vitest'
import { computeQuality, type QualityRows, type QualityTrip } from './rules'

const TODAY = '2026-12-26'
const trip = (id: string, over: Partial<QualityTrip> = {}): QualityTrip => ({
  id, client: `Client ${id}`, guideId: 'g1', status: 'completed', predatesCare: false, dates: { start: '2026-12-10', end: '2026-12-14' },
  deposit: { cents: 20000, currency: 'EUR', eurRate: 1 }, refunds: [], linkSentAt: null, ...over,
})
const refund = (cents: number) => ({ id: String(cents), cents, on: '2026-12-20', stripe: true })
const GUIDES = [{ id: 'g1', name: 'Ada' }, { id: 'g2', name: 'Bo' }]
const quality = (over: Partial<QualityRows> = {}) => computeQuality({ trips: [], guides: GUIDES, reviews: [], problems: [], ...over }, TODAY)
const asked = (...trips: QualityTrip[]) => quality({ trips }).toAsk.map(r => r.id)

describe('who is asked', () => {
  it('after the trip: Completed, or the confirmed end is in the past', () => {
    expect(asked(
      trip('completed', { dates: null }), trip('ended', { status: 'paid', dates: { start: '2026-12-20', end: '2026-12-25' } }),
      trip('today', { status: 'paid', dates: { start: '2026-12-20', end: TODAY } }), trip('no-dates', { status: 'paid', dates: null }),
      trip('cancelled', { status: 'cancelled' }),
    )).toEqual(['ended', 'completed'])
  })

  it('RED: not a trip from before "Opieka", nor one refunded in full; a partial refund stays', () => {
    const rows = quality({ trips: [
      trip('old', { predatesCare: true }), trip('refunded', { refunds: [refund(5000), refund(15000)] }), trip('partly', { refunds: [refund(5000)] }),
    ] })
    expect(rows.toAsk.map(r => r.id)).toEqual(['partly'])
    expect(rows.left).toEqual({ reviews: 0, trips: 1, percent: 0 })
  })

  it('the ones without the link first; a client with a review leaves the list and counts as left', () => {
    const rows = quality({
      trips: [trip('sent', { linkSentAt: '2026-12-15T10:00:00Z' }), trip('not-sent'), trip('done', { linkSentAt: '2026-12-15T10:00:00Z' })],
      reviews: [{ inquiryId: 'done', guideId: 'g1' }],
    })
    expect(rows.toAsk.map(r => r.id)).toEqual(['not-sent', 'sent'])
    expect(rows.reviewed.map(r => r.id)).toEqual(['done'])
    expect(rows.left).toEqual({ reviews: 1, trips: 3, percent: 33 })
  })

  it('a review of a trip that is not counted does not raise "Reviews left"', () => {
    expect(quality({ trips: [trip('old', { predatesCare: true }), trip('new')], reviews: [{ inquiryId: 'old', guideId: 'g1' }] }).left).toEqual({ reviews: 0, trips: 1, percent: 0 })
  })

  it('no clients: nothing is divided by zero', () => {
    expect(quality().left).toEqual({ reviews: 0, trips: 0, percent: null })
    expect(quality().toAsk).toEqual([])
  })
})

describe('guides', () => {
  it('every guide, most trips first; the older trips count', () => {
    expect(quality({
      trips: [trip('a', { guideId: 'g2' }), trip('old', { guideId: 'g2', predatesCare: true }), trip('ahead', { guideId: 'g1', status: 'paid', dates: { start: '2027-06-01', end: '2027-06-03' } })],
      problems: [{ guideId: 'g2' }], reviews: [{ inquiryId: 'a', guideId: 'g2' }],
    }).guides).toEqual([{ id: 'g2', name: 'Bo', trips: 2, problems: 1, reviews: 1 }, { id: 'g1', name: 'Ada', trips: 0, problems: 0, reviews: 0 }])
  })

  it('a review, a problem and a trip without a guide belong to nobody and break nothing', () => {
    const rows = quality({ trips: [trip('a', { guideId: null })], problems: [{ guideId: null }], reviews: [{ inquiryId: 'a', guideId: null }, { inquiryId: 'b', guideId: 'gone' }] })
    expect(rows.guides.map(g => [g.trips, g.problems, g.reviews])).toEqual([[0, 0, 0], [0, 0, 0]])
    expect(rows.reviewed).toEqual([expect.objectContaining({ id: 'a', guide: null })])
    expect(rows.left.percent).toBe(100)
  })

  it('one client is one review, also when the old form\'s words were pasted into Reviews', () => {
    const same = { inquiryId: 'a', guideId: 'g1' }
    const rows = quality({ trips: [trip('a')], reviews: [same, same] })
    expect([rows.left.reviews, rows.guides[0].reviews]).toEqual([1, 1])
  })
})
