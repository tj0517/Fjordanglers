/**
 * What the Inquiries list (FA-A.22) and the inquiry card (FA-A.23) must say the same way: which messages
 * count, who wrote them, when the inquiry arrived, the trip. Pure, no I/O.
 */
import { knownTrip } from './funnel-facts'
import { TRIP_LENGTH_OPTIONS } from './trip-length'

/** The rest is a draft, still queued or failed: it never reached anyone. */
export const REACHED = ['sent', 'delivered', 'read', 'received']

export type MessageAuthor = 'client' | 'us' | 'us-to-guide' | 'guide'
export type MessageChannel = 'email' | 'whatsapp' | 'instagram' | 'sms'

/** The first message lives on the inquiry itself: the website's form, or `typed` in by a person of the team (FA-A.37). */
export type FirstMessageChannel = 'form' | 'typed'
export const firstMessageChannel = (source: string | null): FirstMessageChannel => (source === 'manual' ? 'typed' : 'form')

export function authorOf({ direction, counterpart }: { direction: string; counterpart: string }): MessageAuthor {
  if (counterpart === 'guide') return direction === 'outbound' ? 'us-to-guide' : 'guide'
  return direction === 'outbound' ? 'us' : 'client'
}

/** The latest of some times as the database writes them; the text itself is returned. */
export function latestOf(first: string, ...rest: (string | null | undefined)[]): string {
  return rest.reduce<string>((latest, at) => (at != null && Date.parse(at) > Date.parse(latest) ? at : latest), first)
}

/**
 * When the inquiry reached us. Its own `created_at` can be set back to the real date of an inquiry
 * typed in by hand; the event of its creation cannot.
 */
export function arrivalOf(createdAt: string, created: { created_at: string } | undefined): string {
  return latestOf(createdAt, created?.created_at)
}

function tripLengthText(days: number | null, bucket: string | null): string | null {
  if (days != null) return days === 1 ? '1 day' : `${days} days`
  return TRIP_LENGTH_OPTIONS.find(o => o.value === bucket)?.label ?? null
}

type TripRow = Parameters<typeof knownTrip>[0] & {
  details: { confirmed_party_size: number | null } | null
  ai:      Parameters<typeof knownTrip>[2]
}

export interface TripFacts {
  country:    string | null
  partySize:  number | null
  /** "3 days", "4–7 days". */
  tripLength: string | null
}

export function tripFacts(row: TripRow, experienceCountry: string | null): TripFacts {
  const trip = knownTrip(row, row.details?.confirmed_party_size ?? null, row.ai)
  return {
    country:    trip.country?.trim() || experienceCountry,
    partySize:  trip.partySize,
    tripLength: tripLengthText(trip.days, trip.length),
  }
}
