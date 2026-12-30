'use client'

import { useState } from 'react'
import type { GuideCalendar as Calendar } from '@fa/db/guides/calendar'
import { CARD } from '@/components/ui/controls'
import { Legend, LegendItem, MonthGrid } from '@/components/ui/month-grid'
import { dateText } from '@/lib/inquiry-list'
import { monthOf } from '@/lib/month'

const LOOKS = {
  conflict:  { cell: 'border-danger bg-danger-wash font-semibold text-danger',   mark: 'rounded-[3px] border border-danger bg-danger-wash' },
  requested: { cell: 'border-accent bg-accent/15 font-semibold text-primary',    mark: 'rounded-[3px] border border-accent bg-accent/15' },
  calendar:  { cell: 'border-transparent bg-control text-primary',               mark: 'rounded-[3px] bg-control' },
  blocked:   { cell: 'border-transparent bg-wash text-muted line-through',       mark: 'rounded-[3px] border border-line bg-wash' },
  free:      { cell: 'border-transparent text-primary',                          mark: '' },
  past:      { cell: 'border-transparent text-control-strong',                   mark: '' },
}

/**
 * The calendar of the guide being asked (FA-A.46), as in the old panel: the requested dates, the days the
 * guide blocked, the days busy in their connected calendar, and where these meet. With nothing known it says
 * so: an empty month would look like "free".
 */
export function GuideCalendar({ name, calendar, dates }: { name: string; calendar: Calendar; dates: string[] }) {
  const { today, busy, sync, readOn } = calendar
  const requested = new Set(dates.filter(d => d !== ''))
  const [month, setMonth] = useState(() => monthOf([...requested].sort()[0] ?? today))

  if (busy.length === 0 && sync !== 'ok') {
    return (
      <Box name={name}>
        <p className="p-4 text-primary">
          {sync === 'none'
            ? `${name} has no connected calendar and no blocked days. It is not known when they are free.`
            : `${name}'s calendar is no longer connected${readOn == null ? '' : ` (last read ${dateText(readOn, today)})`} and they have no blocked days. It is not known when they are free.`}
        </p>
      </Box>
    )
  }

  const busyOn = new Map(busy.map(d => [d.date, d]))
  const conflicts = [...requested].filter(d => busyOn.has(d)).sort()
  const day = (date: string) => {
    const taken = busyOn.get(date)
    const state = taken != null
      ? requested.has(date) ? 'conflict' : taken.inCalendar ? 'calendar' : 'blocked'
      : requested.has(date) ? 'requested' : date < today ? 'past' : 'free'
    const why = [
      requested.has(date) ? 'requested' : null,
      taken?.byGuide === true ? 'blocked by the guide' : null,
      taken?.inCalendar === true ? 'busy in their calendar' : null,
    ].filter(part => part != null).join(', ')
    return (
      <span data-date={date} data-state={state} title={why === '' ? undefined : why}
        className={`flex h-9 items-center justify-center rounded-control border text-[13px] ${LOOKS[state].cell}`}>
        {Number(date.slice(8))}{why !== '' && <span className="sr-only">: {why}</span>}
      </span>
    )
  }

  return (
    <Box name={name}>
      {conflicts.length > 0 && (
        <p role="status" className="border-b border-danger-line bg-danger-wash px-3 py-2 font-medium text-danger">
          Busy on {conflicts.length === 1 ? 'a requested date' : 'requested dates'}: {conflicts.map(d => dateText(d, today)).join(', ')}
        </p>
      )}
      <MonthGrid month={month} onMonth={setMonth} day={day} legend={
        <Legend>
          <LegendItem mark={LOOKS.requested.mark}>Requested date</LegendItem>
          <LegendItem mark={LOOKS.blocked.mark}>Blocked by guide</LegendItem>
          <LegendItem mark={LOOKS.calendar.mark}>Busy in calendar</LegendItem>
          <LegendItem mark={LOOKS.conflict.mark}>Conflict</LegendItem>
        </Legend>
      } />
      {sync !== 'ok' && (
        <p className="border-t border-line-soft px-3 py-2.5 text-[12.5px] text-muted">
          {sync === 'none' ? 'No connected calendar: only the days the guide blocked are marked.' : `Their calendar is no longer read${readOn == null ? '' : ` (last on ${dateText(readOn, today)})`}: the days may be out of date.`}
        </p>
      )}
    </Box>
  )
}

const Box = ({ name, children }: { name: string; children: React.ReactNode }) =>
  <section aria-label={`Calendar of ${name}`} className={`${CARD} min-w-0 overflow-hidden text-[13.5px]`}>{children}</section>
