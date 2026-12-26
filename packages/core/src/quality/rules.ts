/**
 * How the trips turned out and whom to ask for a review (FA-A.41). Pure: the rows come from ./read.ts.
 *
 * The rules (tj, 2026-12-26, docs/tasks/FA-A.41.md):
 * - A trip is after its trip when it is Completed, or its confirmed end is in the past.
 * - People to ask, and "Reviews left", cover only trips since "Opieka" started, and never one whose deposit
 *   was refunded in full. The number of trips of a guide includes the older ones.
 * - A client left a review once one is linked to them: in Reviews, or sent through our old form.
 */
import { isTripOver, type CareState } from '../inquiries/care'
import { canonicalStatus } from '../inquiries/state'
import { isBooking, type Payment } from '../money/rules'

export interface QualityTrip extends Pick<CareState, 'status' | 'predatesCare' | 'dates'>, Pick<Payment, 'deposit' | 'refunds'> {
  id:         string
  client:     string
  guideId:    string | null
  /** When the message with our Trustpilot link went out, ISO 8601; null: it did not. */
  linkSentAt: string | null
}

const isAfterTrip = (trip: Pick<CareState, 'status' | 'dates'>, today: string) =>
  canonicalStatus(trip.status) === 'completed' || isTripOver(trip, today)

/** Is this one of the clients "Ask for a review" and "Reviews left" are about. */
export function countsForReviews(trip: Omit<QualityTrip, 'id' | 'client' | 'guideId' | 'linkSentAt'>, today: string): boolean {
  const refundedInFull = trip.refunds.length > 0 && !isBooking(trip)
  return isAfterTrip(trip, today) && !trip.predatesCare && !refundedInFull
}

export interface ReviewClientRow {
  id:         string
  client:     string
  guide:      string | null
  /** The confirmed last day; null: Completed without confirmed dates. */
  tripEnd:    string | null
  linkSentAt: string | null
}

export interface GuideResult { id: string; name: string; trips: number; problems: number; reviews: number }

export interface QualityNumbers {
  /** Without a review yet: the ones not sent the link first, then the latest trips. */
  toAsk:    ReviewClientRow[]
  reviewed: ReviewClientRow[]
  /** `percent` is null when there is no trip to count. */
  left:     { reviews: number; trips: number; percent: number | null }
  /** Every guide, most trips first. */
  guides:   GuideResult[]
}

export interface QualityRows {
  trips:    QualityTrip[]
  guides:   { id: string; name: string }[]
  /** The inquiry each review is linked to and its guide, once per review. */
  reviews:  { inquiryId: string; guideId: string | null }[]
  /** The guide of each problem. */
  problems: { guideId: string | null }[]
}

function countBy(ids: (string | null)[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const id of ids) if (id != null) counts.set(id, (counts.get(id) ?? 0) + 1)
  return counts
}

export function computeQuality(rows: QualityRows, today: string): QualityNumbers {
  const guideName = new Map(rows.guides.map(g => [g.id, g.name]))
  // One client, one review: the same words can be both in Reviews and in the old form.
  const reviewOf = new Map(rows.reviews.map(r => [r.inquiryId, r]))

  const asked = rows.trips.filter(trip => countsForReviews(trip, today))
    .map((trip): ReviewClientRow => ({
      id: trip.id, client: trip.client, guide: trip.guideId == null ? null : guideName.get(trip.guideId) ?? null,
      tripEnd: trip.dates?.end ?? null, linkSentAt: trip.linkSentAt,
    }))
    .sort((a, b) => Number(a.linkSentAt != null) - Number(b.linkSentAt != null)
      || (b.tripEnd ?? '').localeCompare(a.tripEnd ?? '') || a.client.localeCompare(b.client))
  const reviewed = asked.filter(row => reviewOf.has(row.id))

  const trips = countBy(rows.trips.filter(trip => isAfterTrip(trip, today)).map(t => t.guideId))
  const problems = countBy(rows.problems.map(p => p.guideId))
  const reviews = countBy([...reviewOf.values()].map(r => r.guideId))
  return {
    toAsk: asked.filter(row => !reviewOf.has(row.id)),
    reviewed,
    left: { reviews: reviewed.length, trips: asked.length, percent: asked.length === 0 ? null : Math.round((reviewed.length / asked.length) * 100) },
    guides: rows.guides
      .map(({ id, name }) => ({ id, name, trips: trips.get(id) ?? 0, problems: problems.get(id) ?? 0, reviews: reviews.get(id) ?? 0 }))
      .sort((a, b) => b.trips - a.trips || a.name.localeCompare(b.name)),
  }
}
