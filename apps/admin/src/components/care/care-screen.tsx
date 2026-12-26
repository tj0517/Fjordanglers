import { Link } from '@/components/ui/link'
import { CARE_CONTACTS, CARE_DUE_LABELS, CARE_TICK_LABELS, type TripDates } from '@fa/core/inquiries/care'
import type { CareBoard, CareTrip } from '@fa/core/inquiries/care-board'
import { buttonClass } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { RowLink } from '@/components/ui/row-link'
import { EmptyState } from '@/components/ui/states'
import { ROW, ROWS, ROW_HEAD, TD, TH, Table } from '@/components/ui/table'
import { Tabs } from '@/components/ui/tabs'
import { ConfirmDates, MarkDone } from './care-actions'

export const CARE_TABS = ['today', 'trips'] as const
export type CareTab = (typeof CARE_TABS)[number]

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']

/** "12 III"; the year only when it is not this year. */
function day(value: string, thisYear: string): string {
  const [y, m, d] = value.split('-')
  return `${Number(d)} ${ROMAN[Number(m) - 1]}${y === thisYear ? '' : ` ${y}`}`
}

function datesText(trip: CareTrip, thisYear: string): string {
  const show = ({ start, end }: TripDates) => (start === end ? day(start, thisYear) : `${day(start, thisYear)} – ${day(end, thisYear)}`)
  if (trip.dates != null) return show(trip.dates)
  if (trip.noDates) return 'No dates · voucher'
  return trip.prefill == null ? 'no dates' : `${show(trip.prefill)} (client, not confirmed)`
}

/** "Opieka" (FA-A.29): what is due today, and every paid trip with its four ticks, each in its tab (FA-A.32). */
export function CareScreen({ board, tab = CARE_TABS[0] }: { board: CareBoard; tab?: CareTab }) {
  return (
    <>
      <PageHeader
        crumbs={[['Opieka']]} label="FjordAnglers Admin" title="Opieka"
        tabs={(
          <Tabs
            path="/care" active={tab}
            items={[{ key: 'today', label: 'Na dziś', count: board.due.length }, { key: 'trips', label: 'Wyjazdy', count: board.trips.length }]}
          />
        )}
      />
      <PageBody>
        {tab === 'today' ? <Due board={board} /> : <Trips board={board} />}
      </PageBody>
    </>
  )
}

function Due({ board }: { board: CareBoard }) {
  const year = board.today.slice(0, 4)
  return (
    <section data-section="today">
      <h2 className="sr-only">Na dziś ({board.due.length})</h2>
      {board.due.length === 0
        ? <EmptyState title="Nic na dziś" />
        : (
          <ul className={ROWS}>
            {board.due.map(({ trip, kind }) => (
              <li key={`${trip.id}-${kind}`} data-due={kind} className={`${ROW} flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-6`}>
                <div className="min-w-0">
                  <p className="font-medium">{CARE_DUE_LABELS[kind]}</p>
                  <p className="text-muted">
                    <Link href={`/inquiries/${trip.id}`} className="underline-offset-2 hover:underline">{trip.client}</Link>
                    {' · '}{trip.guide ?? 'no guide'}{' · '}{datesText(trip, year)}
                  </p>
                </div>
                {kind === 'confirm_dates'
                  ? <ConfirmDates inquiryId={trip.id} prefill={trip.prefill} />
                  : (
                    <div className="flex flex-wrap items-start gap-2 lg:shrink-0">
                      {kind === 'after_trip' && <Link href={`/inquiries/${trip.id}?message=after-trip`} className={buttonClass()}>Napisz wiadomość</Link>}
                      <MarkDone inquiryId={trip.id} contact={kind} />
                    </div>
                  )}
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}

function Trips({ board }: { board: CareBoard }) {
  const year = board.today.slice(0, 4)
  if (board.trips.length === 0) return <section data-section="trips"><EmptyState title="No paid trips." /></section>
  return (
    <section data-section="trips">
      {/* One markup: a table on a wide screen, a list of rows on a phone. */}
      <Table className="block lg:table">
        <thead className="hidden lg:table-header-group">
          <tr>
            <th scope="col" className={TH}>Trip</th>
            <th scope="col" className={TH}>Dates</th>
            {CARE_CONTACTS.map(c => <th key={c} scope="col" className={TH}>{CARE_TICK_LABELS[c]}</th>)}
          </tr>
        </thead>
        <tbody className="block lg:table-row-group">
          {board.trips.map(trip => (
            <RowLink key={trip.id} data-trip={trip.id} className="grid grid-cols-2 gap-x-3 gap-y-1 border-b border-line-soft px-3.5 py-3 last:border-0 hover:bg-wash lg:table-row lg:p-0">
              <td className={`col-span-2 block lg:table-cell ${ROW_HEAD} max-lg:p-0`}>
                <Link href={`/inquiries/${trip.id}`}>
                  <span className="font-medium">{trip.client}</span>
                </Link>
                <span className="block text-[12.5px] font-normal text-muted">{trip.guide ?? 'no guide'}{trip.phase === 'completed' ? ' · Completed' : ''}</span>
              </td>
              <td className={`col-span-2 block tabular-nums lg:table-cell ${TD} max-lg:p-0`}>{datesText(trip, year)}</td>
              {CARE_CONTACTS.map(c => {
                const tick = trip.ticks[c]
                return (
                  <td key={c} className={`block tabular-nums lg:table-cell ${TD} max-lg:p-0 max-lg:text-[12.5px]`} data-tick={c}>
                    <span className="text-muted lg:hidden">{CARE_TICK_LABELS[c]} </span>
                    {tick == null
                      ? <span className="text-faint">—</span>
                      : <span>✓ {tick.by} · {day(tick.at, year)}</span>}
                  </td>
                )
              })}
            </RowLink>
          ))}
        </tbody>
      </Table>
    </section>
  )
}
