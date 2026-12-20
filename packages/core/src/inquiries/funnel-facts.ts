/**
 * What is known about the trip at the moment a phase changes (FA-A.21). `transition()` writes it into
 * the payload of every `status.changed`, whoever caused the change; FA-A.28 computes the funnel from it.
 *
 * A key is absent when the fact is unknown: nothing is guessed, and a failed read never stops the
 * change. People, days and country: what the AI read in the thread (the client's newest words), then the
 * form; a number of people that a person corrected wins over both (tj, 2026-12-19).
 *
 * Client components import state.ts, which imports this file, so nothing here may pull in
 * `@fa/db/server` (hence no experience-lookup) or zod (hence no briefSchema).
 */

import type { DbClient } from '@fa/db/db-client'
import { COUNTRIES } from '@fa/db/shared/countries'
import { warsawToday } from './dates'
import { tripLengthOf, type TripLength } from './trip-length'

export interface FunnelDeps {
  /**
   * May the facts the AI read (`inquiry_ai_summaries`) fill the gaps? The app passes its switch
   * AI_PHASE_ENABLED here: off means that table is not even read.
   */
  readAiFacts:    boolean
  /** Units of `toCurrency` for 1 EUR on a day, or null. Without it only EUR values carry a rate. */
  fetchEurRateOn?: (date: string, toCurrency: string) => Promise<number | null>
}

export interface FunnelFacts {
  location?:       string
  party_size?:     number
  /** The bucket of `inquiries.trip_length`: '1' | '2-3' | '4-7' | '7+'. */
  trip_length?:    TripLength
  /** The exact number of days, when known. */
  trip_days?:      number
  value_cents?:    number
  value_currency?: string
  /** Where the value comes from: an offer in the system, or a price in a message we sent. */
  value_source?:   'offer' | 'message'
  /** Units of `value_currency` for 1 EUR, frozen now. Absent when no rate could be read. */
  value_eur_rate?: number
}

const RATE_TIMEOUT_MS = 2_000

export function tripLengthFromDays(days: number): TripLength {
  if (days <= 1) return '1'
  if (days <= 3) return '2-3'
  return days <= 7 ? '4-7' : '7+'
}

type Value = { cents: number; currency: string }
type OfferRow = {
  status: string
  offer_options: { price_cents: number; currency: string; is_accepted: boolean }[]
}

/**
 * The price of the trip according to the offers: the accepted option, else the one price of the
 * offers shown to the client, else the one price of the drafts. Several different prices with none
 * accepted is an unknown value.
 */
export function valueFromOffers(offers: OfferRow[]): Value | null {
  const live = offers.filter(o => ['draft', 'presented', 'accepted'].includes(o.status))
  const groups = [
    live.flatMap(o => o.offer_options.filter(p => p.is_accepted)),
    live.filter(o => o.status !== 'draft').flatMap(o => o.offer_options),
    live.filter(o => o.status === 'draft').flatMap(o => o.offer_options),
  ]
  const prices = groups.find(g => g.length > 0)
  if (prices == null) return null
  const [first] = prices
  const onePrice = prices.every(p => p.price_cents === first.price_cents && p.currency === first.currency)
  return onePrice ? { cents: first.price_cents, currency: first.currency.trim().toUpperCase() } : null
}

async function rateFor(currency: string, deps: FunnelDeps | undefined): Promise<number | null> {
  if (currency === 'EUR') return 1
  if (deps?.fetchEurRateOn == null) return null
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      deps.fetchEurRateOn(warsawToday(), currency),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), RATE_TIMEOUT_MS) }),
    ])
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** The country of the experience an inquiry points at; resolution order as in experience-lookup.ts. */
async function experienceCountry(
  client: DbClient,
  ref: { experience_page_id: string | null; trip_id: string | null },
): Promise<string | null> {
  const [column, id] = ref.experience_page_id != null
    ? ['id', ref.experience_page_id] as const
    : ['trip_id', ref.trip_id] as const
  if (id == null) return null
  const { data } = await client.from('experience_pages').select('country').eq(column, id).limit(1).maybeSingle()
  return data?.country ?? null
}

/** "Norway, Gaula" → "Norway", spelled as on the form. */
function countryOf(tripLocation: string | null | undefined): string | null {
  const country = tripLocation?.split(',')[0].trim()
  if (!country) return null
  return COUNTRIES.find(c => c.toLowerCase() === country.toLowerCase()) ?? country
}

/** `brief.days`; the brief was validated by briefSchema before it was stored. */
function daysOfBrief(brief: unknown): number | null {
  const days = brief != null && typeof brief === 'object' && 'days' in brief ? brief.days : null
  return typeof days === 'number' && Number.isInteger(days) && days > 0 ? days : null
}

/**
 * Which of the known trip facts count, in the order tj chose (FA-A.21): a number of people corrected by
 * a person, then what the AI read (the client's newest words), then the form. Used by the events below
 * and by the Inquiries list, so both always say the same. The country of the experience, when neither
 * the AI nor the form has one, is added by the caller.
 */
export function knownTrip(
  inquiry: { trip_country: string | null; party_size: number | null; trip_length: string | null; brief: unknown },
  confirmedPartySize: number | null,
  ai: { trip_location: string | null; trip_party_size: number | null; trip_days: number | null } | null,
): { country: string | null; partySize: number | null; days: number | null; length: TripLength | null } {
  // The Brief tab saves this field with every other one, filled in from the form. Only a number that
  // differs from the form is a correction.
  const corrected = confirmedPartySize !== inquiry.party_size ? confirmedPartySize : null
  const days = ai?.trip_days ?? daysOfBrief(inquiry.brief)
  return {
    country:   countryOf(ai?.trip_location) ?? inquiry.trip_country,
    partySize: corrected ?? ai?.trip_party_size ?? inquiry.party_size ?? null,
    days,
    length:    days != null ? tripLengthFromDays(days) : tripLengthOf(inquiry.trip_length),
  }
}

/** Never throws: an unreadable fact is an unknown fact. */
export async function readFunnelFacts(
  client: DbClient,
  inquiryId: string,
  deps?: FunnelDeps,
): Promise<FunnelFacts> {
  try {
    const [inquiryRead, detailsRead, offersRead, aiRead] = await Promise.all([
      client.from('inquiries')
        .select('trip_country, party_size, trip_length, brief, trip_id, experience_page_id, offer_total_eur')
        .eq('id', inquiryId).maybeSingle(),
      client.from('inquiry_trip_details').select('confirmed_party_size').eq('inquiry_id', inquiryId).maybeSingle(),
      client.from('offers').select('status, offer_options(price_cents, currency, is_accepted)').eq('inquiry_id', inquiryId),
      deps?.readAiFacts === true
        ? client.from('inquiry_ai_summaries')
            .select('trip_location, trip_party_size, trip_days, value_cents, value_currency')
            .eq('inquiry_id', inquiryId).maybeSingle()
        : null,
    ])
    const inquiry = inquiryRead.data
    if (inquiry == null) return {}
    const ai = aiRead?.data ?? null

    const trip = knownTrip(inquiry, detailsRead.data?.confirmed_party_size ?? null, ai)
    const location = trip.country ?? await experienceCountry(client, inquiry)
    const { partySize, days, length } = trip

    const legacyTotal = Number(inquiry.offer_total_eur ?? 0)
    const offerValue = valueFromOffers((offersRead.data ?? []) as OfferRow[])
      ?? (legacyTotal > 0 ? { cents: Math.round(legacyTotal * 100), currency: 'EUR' } : null)
    const messageValue = ai?.value_cents != null && ai.value_currency != null
      ? { cents: ai.value_cents, currency: ai.value_currency }
      : null
    const value = offerValue ?? messageValue
    const rate = value != null ? await rateFor(value.currency, deps) : null

    return {
      ...(location != null && location !== '' ? { location } : {}),
      ...(partySize != null ? { party_size: partySize } : {}),
      ...(length != null ? { trip_length: length } : {}),
      ...(days != null ? { trip_days: days } : {}),
      ...(value != null ? {
        value_cents:    value.cents,
        value_currency: value.currency,
        value_source:   offerValue != null ? 'offer' as const : 'message' as const,
      } : {}),
      ...(rate != null ? { value_eur_rate: rate } : {}),
    }
  } catch (err) {
    console.error(`[funnel-facts] ${inquiryId}: not read (${err instanceof Error ? err.name : 'unknown error'})`)
    return {}
  }
}
