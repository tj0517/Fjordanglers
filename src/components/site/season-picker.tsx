'use client'

/**
 * Month picker + species tiles (STYLE §5 "Kalendarz"): a row of month chips (the chosen one orange
 * with the 3D edge) and one tile per species with a photo. For the chosen month a species is
 * "best" (navy 3D edge `.b3d`, white on orange tag), "good" (navy 3D edge, navy tag with a navy
 * line) or out of season (dashed line, faded) — tj 2026-12-08, design passes 2–3: a white card never
 * has an orange edge. `?best=navy` in the address draws the best tiles on Fjord Navy with white
 * text instead (a variant to compare, design pass 3).
 * Everything — months, notes, species, photos, ratings — comes from props.
 *
 * The tiles of the chosen month are ordered best → good → out of season (tj 2026-12-08); within a
 * rating they keep the panel's order.
 */

import Image from 'next/image'
import Link from 'next/link'
import { useState, useSyncExternalStore } from 'react'
import { CREAM, INK, LINE, MUTED, NAVY, ON_DARK, SALMON, SALMON_CTA, Tag, PAGE_BG } from './ui'

/** How a best tile is drawn: a white card with the navy 3D edge, or (`?best=navy`) a navy card. */
type BestLook = 'edge' | 'navy'

/** The address does not change while the page is open, so there is nothing to subscribe to. */
const noSubscribe = () => () => {}

export function bestLookFrom(search: string): BestLook {
  return new URLSearchParams(search).get('best') === 'navy' ? 'navy' : 'edge'
}

/** The rating label on the photo: white on the CTA orange (as the chosen month), or navy on cream with a navy line. */
function RatingTag({ rating }: { rating: SeasonRating | undefined }) {
  if (rating == null) return <Tag>Out of season</Tag>
  const best = rating === 'best'
  return (
    <span
      className="f-body"
      data-testid="season-rating-tag"
      style={{
        display: 'inline-block', padding: '5px 8px', borderRadius: 5, lineHeight: 1.1,
        fontSize: '11.5px', fontWeight: 700, letterSpacing: '.07em', textTransform: 'uppercase',
        ...(best
          ? { background: SALMON_CTA, color: '#FFFFFF', border: `1px solid ${SALMON_CTA}` }
          : { background: CREAM, color: NAVY, border: `1px solid ${NAVY}` }),
      }}
    >
      {best ? 'Best' : 'Good'}
    </span>
  )
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
const MONTH_LONG  = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const

type SeasonRating = 'best' | 'good'

const RATING_ORDER = { best: 0, good: 1, off: 2 } as const

/** The month's tiles, best first; a stable sort, so equal ratings keep the panel's order. */
export function orderForMonth<T extends { ratings: Partial<Record<number, SeasonRating>> }>(species: readonly T[], month: number): T[] {
  return [...species].sort((a, b) => RATING_ORDER[a.ratings[month] ?? 'off'] - RATING_ORDER[b.ratings[month] ?? 'off'])
}

export type SeasonSpecies = {
  name:  string
  photo: string
  /** Month (1–12) → rating; a month missing here is out of season. */
  ratings: Partial<Record<number, SeasonRating>>
  /** Month (1–12) → one line under the name; `text` when the month has none. */
  notes?: Partial<Record<number, string>>
  text?:  string
}

export type SeasonMonth = {
  /** 1–12. */
  month: number
  /** "long light days, the busiest month. Book early." */
  note?: string
  /** "See trips in July →". */
  link?: { href: string; label: string }
}

export function SeasonPicker({ months, species, initialMonth }: {
  months: readonly SeasonMonth[]
  species: readonly SeasonSpecies[]
  initialMonth?: number
}) {
  const [month, setMonth] = useState(initialMonth ?? months[0]?.month ?? 1)
  const current = months.find(m => m.month === month)
  // The server draws the default; in the browser the address can switch it for the comparison.
  const bestLook = useSyncExternalStore(noSubscribe, () => bestLookFrom(window.location.search), () => 'edge' as const)

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Month" className="flex flex-wrap gap-2">
        {months.map(m => {
          const on = m.month === month
          return (
            <button
              key={m.month}
              type="button"
              aria-pressed={on}
              onClick={() => setMonth(m.month)}
              className={`f-body ${on ? 'b3d' : ''}`}
              style={{
                minHeight: 46, minWidth: 64, padding: '0 14px', borderRadius: 10, fontSize: 15, fontWeight: 700, cursor: 'pointer',
                ...(on ? { background: SALMON_CTA, color: '#FFFFFF' } : { background: CREAM, color: NAVY, border: `1.5px solid ${LINE}` }),
              }}
            >
              {MONTH_SHORT[m.month - 1]}
            </button>
          )
        })}
      </div>

      {current != null && (current.note != null || current.link != null) && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <p className="f-body m-0 text-[16px]" style={{ lineHeight: 1.5, color: INK }}>
            <b className="f-display text-[22px]" style={{ color: NAVY }}>{MONTH_LONG[current.month - 1]}</b>
            {current.note != null && <> · {current.note}</>}
          </p>
          {current.link != null && (
            <Link href={current.link.href} className="f-body text-[15px] font-bold" style={{ color: SALMON, textDecoration: 'none' }}>{current.link.label}</Link>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="season-species">
        {orderForMonth(species, month).map(sp => {
          const rating = sp.ratings[month]
          const line = sp.notes?.[month] ?? sp.text
          const onNavy = rating === 'best' && bestLook === 'navy'
          return (
            <div
              key={sp.name}
              className={`flex flex-col gap-[10px] ${rating != null ? 'b3d' : ''}`}
              data-rating={rating ?? 'off'}
              data-look={onNavy ? 'navy' : undefined}
              style={{
                padding: 18, borderRadius: 16, background: onNavy ? NAVY : PAGE_BG,
                ...(rating == null ? { border: `1.5px dashed ${LINE}`, opacity: 0.7 } : {}),
              }}
            >
              <div className="relative overflow-hidden" style={{ margin: '-6px -6px 2px', height: 150, borderRadius: 12 }}>
                <Image src={sp.photo} alt={sp.name} fill sizes="(min-width: 1280px) 280px, (min-width: 640px) 50vw, 100vw" className="object-cover" />
                <span className="absolute left-[10px] top-[10px]">
                  <RatingTag rating={rating} />
                </span>
              </div>
              <h3 className="f-display" style={{ margin: 0, fontWeight: 700, fontSize: 22, lineHeight: 1.15, color: onNavy ? '#FFFFFF' : NAVY }}>{sp.name}</h3>
              {line != null && <p className="f-body m-0 text-[14.5px]" style={{ lineHeight: 1.5, color: onNavy ? ON_DARK : MUTED }}>{line}</p>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
