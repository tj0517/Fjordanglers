/**
 * The "Opieka" page (FA-A.29): every paid trip with its dates and ticks, and what is due today.
 * SERVER-ONLY and guarded by the caller, like the Inquiries list. Throws when anything cannot be read.
 */
import { namesOf } from '@fa/db/auth/names'
import { COUNTED, PAGE, readAll } from '@fa/db/read-all'
import { createServiceClient } from '@fa/db/server'
import {
  CARE_CONTACTS, compareTrips, dueToday, initialsOf, isOnCarePage, prefillDates,
  type CareContact, type CareDue, type TripDates,
} from './care'
import { confirmedDates, hasNoDatesException } from './client-ready'
import { warsawToday } from './dates'
import { canonicalStatus } from './state'

interface CareTick { by: string; at: string }

export interface CareTrip {
  id:      string
  client:  string
  /** The assigned guide, not the guide of the page the inquiry came from (FA-A.34). */
  guide:   string | null
  /** Through canonicalStatus(): paid or completed. */
  phase:   string
  /** Confirmed by a person; null until then. */
  dates:   TripDates | null
  /** Allowed without dates: a voucher (FA-A.34). */
  noDates: boolean
  /** From the client's dates, for the two fields of "Potwierdź daty wyjazdu". */
  prefill: TripDates | null
  due:     CareDue[]
  /** Initials and the day (Europe/Warsaw) of each tick; null while not ticked. */
  ticks:   Record<CareContact, CareTick | null>
}

export interface CareBoard {
  today: string
  /** One row per due contact, in the order of the trips. */
  due:   { trip: CareTrip; kind: CareDue }[]
  trips: CareTrip[]
}

/** The statuses, as stored, of an inquiry that is a trip: paid or later. */
export const TRIP_STATUSES = ['paid', 'handed_over', 'completed']

const COLUMNS = `
  id, angler_name, status, requested_dates, assigned_guide_id, guide_assignment_no,
  terms:inquiry_guide_terms(no_dates_at, amount_cents, currency, lines, amount_assignment_no),
  care:inquiry_care(trip_start, trip_end, predates_care,
    cared_at, cared_by, before_30_at, before_30_by, before_7_at, before_7_by, after_trip_at, after_trip_by)
` as const

const warsawDay = (at: string) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' })

export async function readCareBoard(today: string = warsawToday()): Promise<CareBoard> {
  const db = createServiceClient()
  const rows = await readAll(after => db.from('inquiries').select(COLUMNS, COUNTED)
    .in('status', TRIP_STATUSES).gt('id', after).order('id').limit(PAGE))

  const onPage = rows.filter(row => isOnCarePage({
    status:       row.status,
    predatesCare: row.care?.predates_care ?? false,
    done:         { cared: false, before_30: false, before_7: false, after_trip: row.care?.after_trip_at != null },
  }))

  const guideIds = [...new Set(onPage.map(r => r.assigned_guide_id).filter(id => id != null))]
  const people = [...new Set(onPage.flatMap(r => CARE_CONTACTS.map(c => r.care?.[`${c}_by`]).filter(id => id != null)))]
  const [guides, names] = await Promise.all([
    guideIds.length === 0 ? Promise.resolve([]) : db.from('guides').select('id, full_name').in('id', guideIds).then(({ data, error }) => {
      if (error != null) throw new Error(`guides: ${error.message}`)
      return data
    }),
    namesOf(people),
  ])
  const guideName = new Map(guides.map(g => [g.id, g.full_name]))

  const trips = onPage.map((row): CareTrip => {
    const care = row.care
    const dates = confirmedDates(row)
    const noDates = hasNoDatesException(row)
    const ticks = Object.fromEntries(CARE_CONTACTS.map(c => {
      const at = care?.[`${c}_at`]
      const by = care?.[`${c}_by`]
      return [c, at == null ? null : { by: initialsOf(names[by ?? '']), at: warsawDay(at) }]
    })) as Record<CareContact, CareTick | null>
    return {
      id:      row.id,
      client:  row.angler_name,
      guide:   row.assigned_guide_id == null ? null : guideName.get(row.assigned_guide_id) ?? null,
      phase:   canonicalStatus(row.status),
      dates,
      noDates,
      prefill: prefillDates(row.requested_dates),
      due:     dueToday({
        status: row.status, predatesCare: care?.predates_care ?? false, dates, noDates,
        done: Object.fromEntries(CARE_CONTACTS.map(c => [c, ticks[c] != null])) as Record<CareContact, boolean>,
      }, today),
      ticks,
    }
  }).sort(compareTrips)

  return { today, due: trips.flatMap(trip => trip.due.map(kind => ({ trip, kind }))), trips }
}
