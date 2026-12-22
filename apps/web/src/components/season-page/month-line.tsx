'use client'

import { useState } from 'react'
import Link from 'next/link'
import type { SeasonMonth } from '@fa/db/shared/season-page/texts'
import s from './season-page.module.css'

/** July: the first month a visitor sees. */
const OPENS_ON = 6

// The year as a line: x in percent of its width, y in the 150 px of its height.
const x = (month: number) => (month + 0.5) / 12 * 100
const y = (month: number) => 50 + 22 * Math.sin(month * 1.05 + 0.4)
const LINE = Array.from({ length: 111 }, (_, i) => `L${x(i / 10).toFixed(2)} ${y(i / 10).toFixed(2)}`).join('')
const PATH = `M-4 20Q0 ${(y(0) - 14).toFixed(2)} ${LINE.slice(1)}L104 20`

export function MonthLine({ months, tripsLabel, fresh }: {
  months: SeasonMonth[]
  tripsLabel: string
  /** The row of the places still in the works; its link leads to the sign-up. */
  fresh: { heading: string; text: string; link: string }
}) {
  const [open, setOpen] = useState(OPENS_ON)
  const month = months[open]

  return (
    <>
      <div className={s.line} role="group" aria-label="Month">
        <svg viewBox="0 0 100 150" preserveAspectRatio="none" aria-hidden="true"><path d={PATH} /></svg>
        {months.map((m, i) => (
          <button key={m.name} type="button" aria-label={m.name} aria-pressed={i === open} onClick={() => setOpen(i)} style={{ left: `${x(i).toFixed(3)}%`, top: `${y(i).toFixed(2)}px` }}>
            <i />{m.name.slice(0, 3)}
          </button>
        ))}
      </div>
      <div className={s.res} aria-live="polite">
        <div className={s.big}>{month.name}</div>
        <ul>
          {month.rows.map(row => (
            <li key={row.species}>
              <b>{row.species}</b><span>{row.places}</span>
              <Link href={row.href} aria-label={`${tripsLabel}: ${row.species}, ${row.places}`}>{tripsLabel}</Link>
            </li>
          ))}
          {month.isNew && <li><b>{fresh.heading}</b><span>{fresh.text}</span><a href="#signup">{fresh.link}</a></li>}
        </ul>
      </div>
    </>
  )
}
