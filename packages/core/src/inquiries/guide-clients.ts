/**
 * The clients a guide may see (FA-A.34) — the ONE place with that rule. The guide app (FA-M.23) reads
 * clients only through these two functions.
 *
 * SERVER-ONLY, and they run on the service client, which row level security does not stop: `guideId`
 * may only come from the session of the caller (requireGuide()), never from an address, a form or an
 * argument the browser sent. `inquiryId` may come from the address: a client of another guide is null.
 *
 * A client is returned when the trip is paid, or completed after "Opieka" shipped, is assigned to this
 * guide, and misses nothing: the amount is confirmed for this very assignment, and the dates are
 * confirmed or a voucher is allowed without them. Only the fields of GuideClient leave this module:
 * never the client's price, our commission, the deposit or dates nobody confirmed.
 */
import { PAGE, readAll } from '@fa/db/read-all'
import { createServiceClient } from '@fa/db/server'
import { z } from 'zod'
import {
  confirmedAmount, confirmedDates, hasNoDatesException, isReadyTrip, missingFor, READY_COLUMNS, type GuideAmountLine,
} from './client-ready'
import { experienceCountriesOf } from './experience-lookup'
import { tripFacts } from './screen-facts'

export interface GuideClient {
  inquiryId:   string
  name:        string
  email:       string | null
  phone:       string | null
  anglers:     number | null
  country:     string | null
  /** 'YYYY-MM-DD', confirmed by us; null only for a voucher. */
  start:       string | null
  end:         string | null
  /** Allowed without dates. */
  voucher:     boolean
  /** What this guide will receive. */
  amountCents: number
  currency:    string
  lines:       GuideAmountLine[]
}

const COLUMNS = `
  id, angler_name, angler_email, angler_phone, trip_country, party_size, trip_length, brief, trip_id, experience_page_id,
  details:inquiry_trip_details(confirmed_party_size),
  ai:inquiry_ai_summaries(trip_location, trip_party_size, trip_days),
  ${READY_COLUMNS}
` as const

async function readFor(guideId: string, inquiryId: string | null): Promise<GuideClient[]> {
  const db = createServiceClient()
  const rows = await readAll((after) => {
    const mine = db.from('inquiries').select(COLUMNS).eq('assigned_guide_id', guideId).gt('id', after).order('id').limit(PAGE)
    return inquiryId == null ? mine : mine.eq('id', inquiryId)
  })
  const visible = rows.filter(row => row.assigned_guide_id === guideId && isReadyTrip(row) && missingFor(row).length === 0)
  const countries = await experienceCountriesOf(visible)
  return visible.flatMap((row): GuideClient[] => {
    const amount = confirmedAmount(row)
    if (amount == null) return []
    const dates = confirmedDates(row)
    const trip = tripFacts(row, countries.get(row.id) ?? null)
    return [{
      inquiryId:   row.id,
      name:        row.angler_name,
      email:       row.angler_email,
      phone:       row.angler_phone?.trim() || null,
      anglers:     trip.partySize,
      country:     trip.country,
      start:       dates?.start ?? null,
      end:         dates?.end ?? null,
      voucher:     hasNoDatesException(row),
      amountCents: amount.cents,
      currency:    amount.currency,
      lines:       amount.lines,
    }]
  })
}

/** Every client this guide may see, the nearest trip first, vouchers without dates last. */
export async function clientsForGuide(guideId: string): Promise<GuideClient[]> {
  const clients = await readFor(guideId, null)
  return clients.sort((a, b) => (a.start ?? '9999').localeCompare(b.start ?? '9999') || a.inquiryId.localeCompare(b.inquiryId))
}

/** One of them; null when this guide may not see it, whatever the reason. */
export async function clientForGuide(guideId: string, inquiryId: string): Promise<GuideClient | null> {
  if (!z.uuid().safeParse(inquiryId).success) return null
  return (await readFor(guideId, inquiryId)).at(0) ?? null
}
