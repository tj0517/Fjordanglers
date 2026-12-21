import Link from 'next/link'
import { CARE_CONTACTS, CARE_DUE_LABELS, CARE_TICK_LABELS, type TripDates } from '@fa/core/inquiries/care'
import type { CareBoard, CareTrip } from '@fa/core/inquiries/care-board'
import { CARD } from '../guides/ui'
import { ConfirmDates, MarkDone } from './care-actions'

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']

/** "12 III"; the year only when it is not this year. */
function day(value: string, thisYear: string): string {
  const [y, m, d] = value.split('-')
  return `${Number(d)} ${ROMAN[Number(m) - 1]}${y === thisYear ? '' : ` ${y}`}`
}

function datesText(trip: CareTrip, thisYear: string): string {
  const show = ({ start, end }: TripDates) => (start === end ? day(start, thisYear) : `${day(start, thisYear)} – ${day(end, thisYear)}`)
  if (trip.dates != null) return show(trip.dates)
  return trip.prefill == null ? 'no dates' : `${show(trip.prefill)} (client, not confirmed)`
}

const TH = 'px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-primary/40'

/** "Opieka" (FA-A.29): what is due today, then every paid trip with its four ticks. */
export function CareScreen({ board }: { board: CareBoard }) {
  const year = board.today.slice(0, 4)
  return (
    <div className="px-4 py-6 lg:px-8 lg:py-8">
      <h1 className="text-foreground text-3xl font-bold f-display">Opieka</h1>

      <section className={`mt-6 ${CARD}`} data-section="today">
        {/* f-body: the panel's Fraunces file has no "ś". */}
        <h2 className="px-4 pt-4 text-lg font-semibold f-body text-foreground">Na dziś ({board.due.length})</h2>
        {board.due.length === 0
          ? <p className="px-4 pt-2 pb-4 text-sm f-body text-foreground/55">Nic na dziś</p>
          : (
            <ul className="mt-2 divide-y divide-primary/8">
              {board.due.map(({ trip, kind }) => (
                <li key={`${trip.id}-${kind}`} data-due={kind} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-4 py-3 text-sm f-body text-foreground">
                  <div className="min-w-0">
                    <p className="font-semibold">{CARE_DUE_LABELS[kind]}</p>
                    <p className="text-foreground/70">
                      <Link href={`/inquiries/${trip.id}`} className="underline-offset-2 hover:underline">{trip.client}</Link>
                      {' · '}{trip.guide ?? 'no guide'}{' · '}{datesText(trip, year)}
                    </p>
                  </div>
                  {kind === 'confirm_dates'
                    ? <ConfirmDates inquiryId={trip.id} prefill={trip.prefill} />
                    : <MarkDone inquiryId={trip.id} contact={kind} />}
                </li>
              ))}
            </ul>
          )}
      </section>

      <section className={`mt-6 overflow-x-auto ${CARD}`} data-section="trips">
        <table className="w-full text-sm f-body text-foreground">
          <thead>
            <tr className="border-b border-primary/8">
              <th className={TH}>Trip</th>
              <th className={TH}>Dates</th>
              {CARE_CONTACTS.map(c => <th key={c} className={TH}>{CARE_TICK_LABELS[c]}</th>)}
            </tr>
          </thead>
          <tbody>
            {board.trips.map(trip => (
              <tr key={trip.id} data-trip={trip.id} className="relative border-b border-primary/8 last:border-0 hover:bg-primary/4">
                <td className="px-3 py-2">
                  {/* The link covers the whole row: a click anywhere opens the card. */}
                  <Link href={`/inquiries/${trip.id}`} className="after:absolute after:inset-0">
                    <span className="font-semibold">{trip.client}</span>
                  </Link>
                  <span className="block text-xs text-foreground/55">{trip.guide ?? 'no guide'}{trip.phase === 'completed' ? ' · Completed' : ''}</span>
                </td>
                <td className="px-3 py-2 tabular-nums">{datesText(trip, year)}</td>
                {CARE_CONTACTS.map(c => {
                  const tick = trip.ticks[c]
                  return (
                    <td key={c} className="px-3 py-2 tabular-nums" data-tick={c}>
                      {tick == null
                        ? <span className="text-foreground/30">—</span>
                        : <span>✓ {tick.by} · {day(tick.at, year)}</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {board.trips.length === 0 && <p className="px-4 py-4 text-sm f-body text-foreground/55">No paid trips.</p>}
      </section>
    </div>
  )
}
