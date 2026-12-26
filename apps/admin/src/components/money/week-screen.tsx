import type { ReactNode } from 'react'
import { Link } from '@/components/ui/link'
import type { Week, WeekColumn } from '@fa/core/money/screens'
import { PageBody, PageHeader } from '@/components/ui/page'
import { RIGHT, ROW_HEAD, TD, TH, Table } from '@/components/ui/table'
import { euros, leftOut, monthName, spaced, weekText } from '@/lib/money-text'
import { EditGoals } from './edit-goals'

/** One goal: what we have, what we want, and a word about it. */
function Goal({ label, now, goal, note, late = false }: { label: string; now: string; goal: string | null; note?: ReactNode; late?: boolean }) {
  return (
    <tr data-goal={label}>
      <th scope="row" className={ROW_HEAD}>{label}</th>
      <td className={`${TD} whitespace-nowrap`}><b>{now}</b>{goal != null && <span className="text-muted"> / {goal}</span>}</td>
      <td className={`${TD} ${late ? 'text-danger' : 'text-muted'}`}>
        {note}{note != null && goal == null && ' · '}{goal == null && <Link href="/week?edit=goals" className="underline">Set a goal</Link>}
      </td>
    </tr>
  )
}

const ROWS: [string, (column: WeekColumn) => ReactNode][] = [
  ['Inquiries', c => c.inquiries],
  ['Offers', c => c.offers],
  ['Paid', c => c.paid],
  ['Ad spend', c => euros(c.adSpend.cents)],
]

export function WeekScreen({ data, editing }: { data: Week; editing: boolean }) {
  const { goals, aheadCents } = data
  const noRate = data.earned.noRate + data.now.adSpend.noRate + data.before.adSpend.noRate
  return (
    <>
      <PageHeader crumbs={[['Week']]} label="Only for the owner" title={`Week ${weekText(data.week)}`} actions={<EditGoals year={data.year} goals={goals} open={editing} />} />
      <PageBody>
        <div className="flex flex-col gap-4 lg:max-w-[760px] lg:gap-5">
          <Table data-table="goals">
            <tbody>
              <Goal
                label={`Earned ${data.year}`} now={goals.earnedEurCents == null ? euros(data.earned.cents) : spaced(data.earned.cents / 100)}
                goal={goals.earnedEurCents == null ? null : euros(goals.earnedEurCents)}
                late={aheadCents != null && aheadCents < 0}
                note={aheadCents == null ? null : `${aheadCents < 0 ? 'behind' : 'ahead'} by ${euros(Math.abs(aheadCents))}`}
              />
              <Goal label={`Bookings ${monthName(data.month)}`} now={String(data.bookings)} goal={goals.bookingsPerMonth == null ? null : String(goals.bookingsPerMonth)} />
              <Goal
                label="Ads vs earnings" now={data.adsPercent == null ? '—' : `${data.adsPercent}%`}
                goal={goals.adsMaxPercent == null ? null : `max ${goals.adsMaxPercent}%`} note="last 3 months"
              />
            </tbody>
          </Table>
          <Table data-table="weeks">
            <thead>
              <tr>
                <th className={TH}><span className="sr-only">What</span></th>
                <th scope="col" className={`${TH} ${RIGHT}`} title={weekText(data.week)}>this week</th>
                <th scope="col" className={`${TH} ${RIGHT}`} title={weekText(data.weekBefore)}>week before</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([label, of]) => (
                <tr key={label} data-row={label}>
                  <th scope="row" className={ROW_HEAD}>{label}</th>
                  <td className={`${TD} ${RIGHT}`}>{of(data.now)}</td>
                  <td className={`${TD} ${RIGHT} text-muted`}>{of(data.before)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          {noRate > 0 && <p className="text-[12.5px] text-muted">{leftOut(noRate)}</p>}
        </div>
      </PageBody>
    </>
  )
}
