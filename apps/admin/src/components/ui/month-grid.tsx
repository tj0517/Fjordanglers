'use client'

import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { monthDays, monthText, shiftMonth } from '@/lib/month'
import { Button } from './controls'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** One month, Monday first, with arrows; `day` draws the inside of each date. */
export function MonthGrid({ month, onMonth, day, legend }: { month: string; onMonth: (month: string) => void; day: (date: string) => ReactNode; legend?: ReactNode }) {
  return (
    <div data-month={month}>
      <div className="flex items-center justify-between gap-2 border-b border-line-soft px-3 py-2">
        <Button aria-label="Previous month" onClick={() => onMonth(shiftMonth(month, -1))}><ChevronLeft size={16} aria-hidden /></Button>
        <h3 className="font-semibold text-primary" aria-live="polite">{monthText(month)}</h3>
        <Button aria-label="Next month" onClick={() => onMonth(shiftMonth(month, 1))}><ChevronRight size={16} aria-hidden /></Button>
      </div>
      <div className="grid grid-cols-7 gap-1 p-3">
        {WEEKDAYS.map(name => <span key={name} className="pb-1 text-center text-[11.5px] font-medium text-muted">{name}</span>)}
        {monthDays(month).map((date, i) => (date == null ? <span key={`before-${i}`} /> : <div key={date} className="min-w-0">{day(date)}</div>))}
      </div>
      {legend}
    </div>
  )
}

export function Legend({ children }: { children: ReactNode }) {
  return <ul aria-label="Legend" className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line-soft px-3 py-2.5 text-[12.5px] text-subtle">{children}</ul>
}

/** One mark of a legend with its name; `mark` is the look of the mark. */
export function LegendItem({ mark, children }: { mark: string; children: ReactNode }) {
  return <li className="flex items-center gap-1.5"><i aria-hidden className={`size-2.5 flex-none ${mark}`} />{children}</li>
}
