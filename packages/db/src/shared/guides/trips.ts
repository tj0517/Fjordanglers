/**
 * Which trips stand on a guide's public profile (FA-A.45): the pages attached to them in the panel, or,
 * while nothing is attached, the trip pages that name them. Client-safe, no reads.
 */
import { z } from 'zod'
import type { LandingPageKind } from '../landing/page'

/** At most this many attached to one guide; the database function holds the same number. */
export const GUIDE_TRIPS_MAX = 40

/** What the panel sends: three fields of the profile and the attached pages, in order. */
export const GuideScreenInput = z.strictObject({
  guideId:       z.uuid(),
  avatarUrl:     z.string().max(1_000).nullable(),
  backgroundUrl: z.string().max(1_000).nullable(),
  bio:           z.string().trim().max(6_000, 'The description is too long (at most 6,000 characters).').nullable().transform(v => (v === '' ? null : v)),
  tripIds:       z.array(z.uuid()).max(GUIDE_TRIPS_MAX, `Attach at most ${GUIDE_TRIPS_MAX} trips.`).transform(ids => [...new Set(ids)]),
})
export type GuideScreen = Omit<z.output<typeof GuideScreenInput>, 'guideId'>

/** A page as the choice below needs it. `guideIds` are lower-case. */
export interface TripPage {
  id: string
  kind: LandingPageKind
  slug: string | null
  /** It has a visible price box, so it sells one trip; a region page has none and lists such trips. */
  sellsTrip: boolean
  guideIds: ReadonlySet<string>
}

/** A country's page and its /trips list hold everyone's trips, so they are nobody's own trip. */
export function canBeTrip(page: Pick<TripPage, 'kind' | 'slug'>): boolean {
  return page.kind !== 'hub' && page.slug !== 'trips'
}

/** The trips of a guide with nothing attached: the pages that sell a trip and name them, else the region pages that do. */
export function automaticTrips<P extends TripPage>(pages: readonly P[], guideId: string): P[] {
  const own = pages.filter(p => canBeTrip(p) && p.guideIds.has(guideId.toLowerCase()))
  const selling = own.filter(p => p.sellsTrip)
  return selling.length > 0 ? selling : own
}

/**
 * `attached` in its stored order, without the pages that are not public. While none of them is, the
 * automatic list stands in (visitors' reads do not see those rows at all).
 */
export function profileTrips<P extends TripPage>(pages: readonly P[], guideId: string, attached: readonly string[]): P[] {
  const byId = new Map(pages.map(p => [p.id, p]))
  const trips = attached.flatMap(id => byId.get(id) ?? [])
  return trips.length > 0 ? trips : automaticTrips(pages, guideId)
}

/** What to store: nothing while the chosen list is the automatic one, so new pages keep appearing by themselves. */
export function tripsToStore(chosen: readonly string[], automatic: readonly string[]): string[] {
  return chosen.length === automatic.length && chosen.every((id, i) => id === automatic[i]) ? [] : [...chosen]
}
