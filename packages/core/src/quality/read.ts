/**
 * The Quality screen (FA-A.41), read behind requireStaff(). SERVER-ONLY. The rules are in ./rules.ts. Only
 * what the screen draws leaves this file: no e-mail, no phone, no message.
 */
import { requireStaff } from '@fa/db/auth/guards'
import { listGuideNames } from '@fa/db/guides/names'
import { COUNTED, PAGE, readAll } from '@fa/db/read-all'
import { createServiceClient } from '@fa/db/server'
import { confirmedDates, READY_COLUMNS } from '../inquiries/client-ready'
import { warsawToday } from '../inquiries/dates'
import { TRIP_STATUSES } from '../inquiries/care-board'
import { readTripIncidents, type TripIncident } from '../inquiries/incidents'
import { shownRefunds } from '../money/refunds'
import { depositOf } from '../money/rules'
import { computeQuality, type QualityNumbers, type QualityTrip } from './rules'

export interface Quality extends QualityNumbers {
  /** Open ones first, then the newest. */
  problems: (TripIncident & { guide: string | null })[]
}

/** Staff and the owner; throws for anyone else, and when anything cannot be read. */
export async function readQuality(): Promise<Quality> {
  await requireStaff()
  const db = createServiceClient()
  const [guides, tripRows, pasted, sent, incidents] = await Promise.all([
    listGuideNames(),
    readAll(after => db.from('inquiries')
      .select(`id, angler_name, deposit_amount_cents, deposit_currency, deposit_eur_rate, ${READY_COLUMNS},
        deposit_refunds(id, amount_cents, currency, refunded_on, stripe_refund_id, taken_back_at),
        links:inquiry_events!inquiry_events_inquiry_id_fkey(occurred_at)`, COUNTED)
      .in('status', TRIP_STATUSES).eq('links.type', 'review.link_sent')
      .gt('id', after).order('id').limit(PAGE)),
    readAll(after => db.from('testimonials').select('id, inquiry:inquiries!inner(id, assigned_guide_id)', COUNTED).gt('id', after).order('id').limit(PAGE)),
    readAll(after => db.from('reviews').select('id, inquiry:inquiries!inner(id, assigned_guide_id)', COUNTED).not('submitted_at', 'is', null).gt('id', after).order('id').limit(PAGE)),
    readTripIncidents(db, 'all'),
  ])
  const trips = tripRows.map((row): QualityTrip => ({
    id: row.id, client: row.angler_name, guideId: row.assigned_guide_id, status: row.status,
    predatesCare: row.care?.predates_care ?? false, dates: confirmedDates(row),
    deposit: depositOf(row), refunds: shownRefunds(row.deposit_refunds),
    linkSentAt: row.links.map(l => l.occurred_at).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null,
  }))
  const nameOf = new Map(guides.map(g => [g.id, g.name]))
  return {
    ...computeQuality({
      trips, guides, problems: incidents,
      reviews: [...pasted, ...sent].map(({ inquiry }) => ({ inquiryId: inquiry.id, guideId: inquiry.assigned_guide_id })),
    }, warsawToday()),
    problems: incidents.map(i => ({ ...i, guide: i.guideId == null ? null : nameOf.get(i.guideId) ?? null })),
  }
}
