'use client'

import { useEffect, useRef, useState } from 'react'
import type { InquiryListItem } from '@fa/core/inquiries/list'
import { STATUS_LABELS, STATUSES } from '@fa/core/inquiries/state'
import { CARD } from '@/components/ui/controls'
import { Link } from '@/components/ui/link'
import { Legend, LegendItem, MonthGrid } from '@/components/ui/month-grid'
import { PhaseBadge, phaseDot } from '@/components/ui/phase-badge'
import { dateText, inquiriesByDay, tripText } from '@/lib/inquiry-list'
import { monthOf } from '@/lib/month'

const MAX_DOTS = 4
const ALSO = 'border-accent bg-accent/15'
/** "Tuesday 29 December 2026", in two parts: between them Node writes a comma and some browsers do not. */
const DAY_PARTS: Intl.DateTimeFormatOptions[] = [{ weekday: 'long' }, { day: 'numeric', month: 'long', year: 'numeric' }]
const longDay = (day: string) => DAY_PARTS.map(part => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { ...part, timeZone: 'UTC' })).join(' ')
const countText = (count: number) => (count === 0 ? 'no inquiries' : `${count} ${count === 1 ? 'inquiry' : 'inquiries'}`)

interface Props {
  /** Those that match the filters and asked for dates. */
  inquiries: InquiryListItem[]
  today:     string
  day:       string | undefined
  onDay:     (day: string | undefined) => void
  /** The card of an inquiry, with the way back here. */
  addressOf: (id: string) => string
}

/**
 * The calendar of the old panel (FA-A.46): a dot for each inquiry on every date its client asked for, in the
 * colour of its phase. An open day lists its inquiries and marks their other dates, in the other months too.
 */
export function InquiryCalendar({ inquiries, today, day: open, onDay, addressOf }: Props) {
  const [month, setMonth] = useState(() => monthOf(open ?? today))
  const days = inquiriesByDay(inquiries)
  const listed = open == null ? [] : days.get(open) ?? []
  const also = new Set(listed.flatMap(i => i.requestedDates))

  const day = (date: string) => {
    const on = days.get(date) ?? []
    const state = date === open ? 'open' : also.has(date) ? 'also' : 'plain'
    return (
      <button
        type="button" data-date={date} data-state={state} aria-pressed={state === 'open'} aria-current={date === today ? 'date' : undefined}
        aria-label={`${longDay(date)}: ${countText(on.length)}${state === 'also' ? ', another date of the same inquiries' : ''}`}
        onClick={() => onDay(state === 'open' ? undefined : date)}
        className={`flex min-h-14 w-full flex-col items-center gap-1.5 rounded-control border px-0.5 pt-2 pb-1.5 text-[13px] transition-colors lg:min-h-16 ${
          state === 'open' ? 'border-primary bg-control font-semibold text-primary' : state === 'also' ? `${ALSO} text-primary` : `border-transparent hover:bg-background ${on.length > 0 ? 'text-primary' : 'text-muted'}`}`}
      >
        <span className={date === today ? 'font-semibold underline underline-offset-2' : undefined}>{Number(date.slice(8))}</span>
        {on.length > 0 && (
          <span className="flex flex-wrap items-center justify-center gap-0.5">
            {on.slice(0, MAX_DOTS).map(i => <i key={i.id} aria-hidden data-dot={i.phase} className={`size-[7px] flex-none rounded-full ${phaseDot(i.phase)}`} />)}
            {on.length > MAX_DOTS && <span className="text-[10.5px] leading-none text-subtle">+{on.length - MAX_DOTS}</span>}
          </span>
        )}
      </button>
    )
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className={`${CARD} min-w-0 overflow-hidden`}>
        <MonthGrid month={month} onMonth={setMonth} day={day} legend={
          <Legend>
            {STATUSES.map(phase => <LegendItem key={phase} mark={`rounded-full ${phaseDot(phase)}`}>{STATUS_LABELS[phase]}</LegendItem>)}
            {open != null && <LegendItem mark={`rounded-[3px] border ${ALSO}`}>Other dates of the same inquiries</LegendItem>}
          </Legend>
        } />
      </div>
      {open == null
        ? <p className={`${CARD} p-4 text-muted`}>{inquiries.length === 0 ? 'No inquiries with requested dates' : 'Choose a day to see its inquiries.'}</p>
        : <Day key={open} day={open} today={today} inquiries={listed} addressOf={addressOf} />}
    </div>
  )
}

function Day({ day, today, inquiries, addressOf }: { day: string; today: string; inquiries: InquiryListItem[]; addressOf: Props['addressOf'] }) {
  const box = useRef<HTMLElement>(null)
  // On a phone the day opens under the month, which may be past the edge of the screen; beside it nothing moves.
  useEffect(() => {
    if (!window.matchMedia('(min-width: 1024px)').matches) box.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  return (
    <section ref={box} aria-label="Inquiries of the day" className={`${CARD} min-w-0 overflow-hidden`}>
      <div className="border-b border-line-soft px-4 py-3">
        <h3 className="font-semibold text-primary">{longDay(day)}</h3>
        <p className="text-[12.5px] text-muted first-letter:uppercase">{countText(inquiries.length)}</p>
      </div>
      <ul>
        {inquiries.map(item => (
          <li key={item.id} data-inquiry={item.id} className="border-b border-line-soft last:border-b-0">
            <Link href={addressOf(item.id)} className="grid gap-1.5 px-4 py-3 transition-colors hover:bg-background">
              <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="min-w-0 font-semibold break-words text-primary">{item.name}</span>
                <PhaseBadge phase={item.phase} silent={item.wentSilent != null} />
              </span>
              {item.tripTitle != null && <span className="break-words">{item.tripTitle}</span>}
              {tripText(item) !== '' && <span className="text-[12.5px] text-muted">{tripText(item)}</span>}
              <span className="flex flex-wrap gap-1 text-[12.5px]">
                {item.requestedDates.map(date => (
                  <span key={date} className={`rounded-[4px] border px-1.5 whitespace-nowrap ${date === day ? 'border-primary bg-control font-semibold text-primary' : ALSO}`}>{dateText(date, today)}</span>
                ))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
