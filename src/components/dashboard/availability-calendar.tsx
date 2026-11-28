'use client'

import { useState, useTransition, useMemo } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { setAvailability } from '@/actions/availability'

// ─── Constants ────────────────────────────────────────────────────────────────

const MONTHS = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December',
]
const DOW_HEADERS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isoDate(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`
}
function firstDayOffset(y: number, m: number): number {
  return (new Date(y, m - 1, 1).getDay() + 6) % 7
}
function daysInMonth(y: number, m: number): number {
  return new Date(y, m, 0).getDate()
}
function todayISO(): string {
  const d = new Date()
  return isoDate(d.getFullYear(), d.getMonth() + 1, d.getDate())
}

// ─── Component ────────────────────────────────────────────────────────────────

interface Props {
  /** ISO dates the guide BLOCKED by hand (source `manual`). Default state = available. */
  initialDates: string[]
  /**
   * ISO dates busy in the guide's connected calendar (source `calendar`, FA-M.13). Read-only here:
   * they come from the sync and are freed in the calendar itself. Shown apart from manual blocks.
   */
  calendarDates?: string[]
}

/** Same wording as the server's refusal in setAvailability (FA-M.09 D2 follow-up b). */
const CALENDAR_DAY_HINT =
  'This day is busy in your connected calendar, so it stays blocked. Free it in your calendar — FjordAnglers picks that up at the next sync.'

export function AvailabilityCalendar({ initialDates, calendarDates = [] }: Props) {
  const today = useMemo(() => todayISO(), [])
  const now   = new Date()

  // Calendar state
  const [viewYear,  setViewYear]  = useState(now.getFullYear())
  const [viewMonth, setViewMonth] = useState(now.getMonth() + 1)
  const [blocked,   setBlocked]   = useState<Set<string>>(() => new Set(initialDates))
  const calendarBusy              = useMemo(() => new Set(calendarDates), [calendarDates])
  const [selected,  setSelected]  = useState<Set<string>>(new Set())
  const [multiMode, setMultiMode] = useState(false)
  const [pending, start]          = useTransition()
  const [error, setError]         = useState<string | null>(null)

  // ── Month nav ───────────────────────────────────────────────────────────────
  function prevMonth() {
    setSelected(new Set())
    if (viewMonth === 1) { setViewYear(y => y - 1); setViewMonth(12) }
    else setViewMonth(m => m - 1)
  }
  function nextMonth() {
    setSelected(new Set())
    if (viewMonth === 12) { setViewYear(y => y + 1); setViewMonth(1) }
    else setViewMonth(m => m + 1)
  }

  // ── Single-click toggle ─────────────────────────────────────────────────────
  function handleDayClick(iso: string) {
    if (iso < today) return
    if (multiMode) {
      setSelected(prev => {
        const next = new Set(prev)
        next.has(iso) ? next.delete(iso) : next.add(iso)
        return next
      })
      return
    }
    if (calendarBusy.has(iso)) { setError(CALENDAR_DAY_HINT); return }
    const wasBlocked = blocked.has(iso)
    const snapshot   = new Set(blocked)
    const next       = new Set(blocked)
    wasBlocked ? next.delete(iso) : next.add(iso)
    setBlocked(next)
    setError(null)
    start(async () => {
      const res = await setAvailability([iso], !wasBlocked)
      if (!res.success) { setBlocked(snapshot); setError(res.error) }
    })
  }

  // ── Bulk apply ──────────────────────────────────────────────────────────────
  function applyBulk(makeBlocked: boolean) {
    const days = Array.from(selected)
    if (days.length === 0) return
    const snapshot = new Set(blocked)
    const next = new Set(blocked)
    if (makeBlocked) days.forEach(d => next.add(d))
    else days.forEach(d => next.delete(d))
    setBlocked(next)
    setSelected(new Set())
    setError(null)
    start(async () => {
      const res = await setAvailability(days, makeBlocked)
      if (!res.success) { setBlocked(snapshot); setError(res.error) }
    })
  }

  // ── Calendar cells ──────────────────────────────────────────────────────────
  const numDays = daysInMonth(viewYear, viewMonth)
  const offset  = firstDayOffset(viewYear, viewMonth)
  const cells: (number | null)[] = [
    ...Array<null>(offset).fill(null),
    ...Array.from({ length: numDays }, (_, i) => i + 1),
  ]

  // Plain computation — at most 31 iterations; the React Compiler memoises it.
  let blockedThisMonth = 0
  for (let d = 1; d <= numDays; d++) {
    const iso = isoDate(viewYear, viewMonth, d)
    if (iso >= today && (blocked.has(iso) || calendarBusy.has(iso))) blockedThisMonth++
  }

  return (
    <div>

      {/* ── Full-size calendar ──────────────────────────────────────────────── */}
      <div
        className="rounded-[24px] overflow-hidden"
        style={{
          background: '#FDFAF7',
          border:     '1px solid rgba(10,46,77,0.08)',
          boxShadow:  '0 2px 16px rgba(10,46,77,0.05)',
        }}
      >
        {/* Month nav */}
        <div
          className="flex items-center justify-between px-6 py-4"
          style={{ borderBottom: '1px solid rgba(10,46,77,0.07)' }}
        >
          <button
            type="button"
            onClick={prevMonth}
            disabled={pending}
            className="w-9 h-9 flex items-center justify-center rounded-full transition-colors"
            style={{ color: '#0A2E4D', background: 'rgba(10,46,77,0.05)' }}
            aria-label="Previous month"
          >
            <ChevronLeft size={16} strokeWidth={2} />
          </button>

          <div className="text-center">
            <p className="text-lg font-bold f-display" style={{ color: '#0A2E4D' }}>
              {MONTHS[viewMonth - 1]} {viewYear}
            </p>
            <p className="text-[11px] f-body mt-0.5" style={{ color: 'rgba(10,46,77,0.38)' }}>
              {blockedThisMonth > 0
                ? `${blockedThisMonth} day${blockedThisMonth !== 1 ? 's' : ''} blocked`
                : 'All days available'}
            </p>
          </div>

          <button
            type="button"
            onClick={nextMonth}
            disabled={pending}
            className="w-9 h-9 flex items-center justify-center rounded-full transition-colors"
            style={{ color: '#0A2E4D', background: 'rgba(10,46,77,0.05)' }}
            aria-label="Next month"
          >
            <ChevronRight size={16} strokeWidth={2} />
          </button>
        </div>

        {/* Day-of-week headers */}
        <div className="grid grid-cols-7 px-4 pt-4 pb-2">
          {DOW_HEADERS.map(h => (
            <div key={h} className="flex items-center justify-center">
              <span
                className="text-[10px] font-bold f-body uppercase tracking-[0.12em]"
                style={{ color: 'rgba(10,46,77,0.3)' }}
              >
                {h}
              </span>
            </div>
          ))}
        </div>

        {/* Day grid */}
        <div className="grid grid-cols-7 gap-1 px-4 pb-4">
          {cells.map((day, i) => {
            if (day === null) return <div key={`e-${i}`} />
            const iso       = isoDate(viewYear, viewMonth, day)
            const isPast    = iso < today
            const isCal     = calendarBusy.has(iso)
            const isBlocked = blocked.has(iso) && !isCal   // a day busy in both shows as calendar
            const isSel     = selected.has(iso)
            const source    = isPast ? undefined : isCal ? 'calendar' : isBlocked ? 'manual' : undefined

            return (
              <button
                key={iso}
                type="button"
                data-date={iso}
                data-source={source}
                aria-label={source === 'calendar' ? `${day} — busy in your calendar`
                  : source === 'manual' ? `${day} — blocked by you` : undefined}
                disabled={isPast || pending}
                onClick={() => handleDayClick(iso)}
                className="h-12 w-full flex items-center justify-center rounded-xl text-[15px] f-body transition-all"
                style={{
                  background: isSel
                    ? 'rgba(230,126,80,0.15)'
                    : isCal && !isPast
                    ? 'rgba(10,46,77,0.16)'
                    : isBlocked && !isPast
                    ? 'rgba(10,46,77,0.07)'
                    : 'transparent',
                  color: isPast
                    ? 'rgba(10,46,77,0.13)'
                    : isSel
                    ? '#C05C28'
                    : isCal
                    ? 'rgba(10,46,77,0.6)'
                    : isBlocked
                    ? 'rgba(10,46,77,0.28)'
                    : 'rgba(10,46,77,0.72)',
                  border: isSel
                    ? '1.5px solid rgba(230,126,80,0.35)'
                    : isCal && !isPast
                    ? '1.5px solid rgba(10,46,77,0.16)'
                    : isBlocked && !isPast
                    ? '1.5px solid rgba(10,46,77,0.1)'
                    : '1.5px solid transparent',
                  textDecoration: isBlocked && !isPast ? 'line-through' : 'none',
                  cursor:     isPast ? 'default' : 'pointer',
                  fontWeight: isBlocked && !isPast ? 400 : 500,
                  opacity:    isPast ? 0.35 : 1,
                }}
              >
                {day}
              </button>
            )
          })}
        </div>

        {/* Toolbar */}
        <div
          className="px-5 py-3 flex items-center justify-between"
          style={{ borderTop: '1px solid rgba(10,46,77,0.06)' }}
        >
          <button
            type="button"
            onClick={() => { setMultiMode(m => !m); setSelected(new Set()) }}
            className="flex items-center gap-1.5 text-xs f-body font-semibold px-3 py-1.5 rounded-full transition-all"
            style={{
              background: multiMode ? 'rgba(10,46,77,0.09)' : 'rgba(10,46,77,0.04)',
              color:      multiMode ? '#0A2E4D' : 'rgba(10,46,77,0.5)',
              border:     multiMode ? '1px solid rgba(10,46,77,0.18)' : '1px solid transparent',
            }}
          >
            <span style={{ fontSize: 10 }}>{multiMode ? '✓' : '☐'}</span>
            Multi-select
          </button>

          {pending && (
            <span className="text-[11px] f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>
              Saving…
            </span>
          )}
        </div>

        {/* Bulk action bar */}
        {selected.size > 0 && (
          <div className="px-5 pb-4 flex items-center gap-2 flex-wrap">
            <span className="text-xs f-body font-semibold w-full mb-1" style={{ color: '#0A2E4D' }}>
              {selected.size} day{selected.size !== 1 ? 's' : ''} selected
            </span>
            <button
              type="button"
              onClick={() => applyBulk(true)}
              disabled={pending}
              className="flex-1 py-2 rounded-xl text-xs font-bold f-body"
              style={{ background: 'rgba(10,46,77,0.08)', color: 'rgba(10,46,77,0.6)', border: '1px solid rgba(10,46,77,0.12)' }}
            >
              Block selected
            </button>
            <button
              type="button"
              onClick={() => applyBulk(false)}
              disabled={pending}
              className="flex-1 py-2 rounded-xl text-xs font-bold f-body"
              style={{ background: 'rgba(230,126,80,0.12)', color: '#C05C28', border: '1px solid rgba(230,126,80,0.25)' }}
            >
              Unblock selected
            </button>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="text-xs f-body px-1"
              style={{ color: 'rgba(10,46,77,0.32)' }}
            >
              Clear
            </button>
          </div>
        )}

        {error != null && (
          <div className="px-5 pb-3">
            <p className="text-xs f-body" style={{ color: '#DC2626' }}>{error}</p>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-3 px-1">
        <div className="flex items-center gap-1.5">
          <div className="w-4 h-4 rounded-lg" style={{
            background: 'transparent',
            border: '1.5px solid rgba(10,46,77,0.12)',
          }} />
          <span className="text-[11px] f-body" style={{ color: 'rgba(10,46,77,0.45)' }}>Available (default)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-4 h-4 rounded-lg" style={{
            background: 'rgba(10,46,77,0.07)',
            border: '1.5px solid rgba(10,46,77,0.1)',
          }} />
          <span className="text-[11px] f-body" style={{ color: 'rgba(10,46,77,0.45)' }}>Blocked here by you</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-4 h-4 rounded-lg" style={{
            background: 'rgba(10,46,77,0.16)',
            border: '1.5px solid rgba(10,46,77,0.16)',
          }} />
          <span className="text-[11px] f-body" style={{ color: 'rgba(10,46,77,0.45)' }}>Busy — from your calendar</span>
        </div>
      </div>

    </div>
  )
}
