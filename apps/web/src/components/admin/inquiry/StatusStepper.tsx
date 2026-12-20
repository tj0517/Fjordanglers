'use client'
import { STATUSES, STATUS_LABELS, STATUS_MEANINGS, type InquiryStatus } from '@fa/core/inquiries/state'
import { cn } from '@/lib/utils'

/** Phases beside the line: shown as a pill, not as a step. */
type SideStatus = 'postponed' | 'lost' | 'cancelled'
type StepStatus = Exclude<InquiryStatus, SideStatus>

function isSideStatus(s: InquiryStatus): s is SideStatus {
  return s === 'postponed' || s === 'lost' || s === 'cancelled'
}

// Steps are all other statuses in order — derived from STATUSES, never hardcoded
const STEP_STATUSES = STATUSES.filter((s): s is StepStatus => !isSideStatus(s))

/** Segmented stage bar (FA-1.32 mockup): one segment per step of the line, filled up to the current one. */
export function StatusStepper({ current }: { current: InquiryStatus }) {
  if (isSideStatus(current)) {
    return (
      <div
        className={cn(
          'inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold f-body border self-start',
          current === 'postponed'
            ? 'bg-muted border-border text-muted-foreground'
            : 'bg-destructive/10 border-destructive/25 text-destructive',
        )}
        data-status={current}
        aria-label={STATUS_LABELS[current]}
      >
        <span className="text-[8px]" aria-hidden="true">●</span>
        {STATUS_LABELS[current]}
        <span className="text-xs font-normal opacity-70">— {STATUS_MEANINGS[current]}</span>
      </div>
    )
  }

  const currentIndex = STEP_STATUSES.indexOf(current)

  return (
    <div className="flex flex-col gap-2" role="list" aria-label="Stage">
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${STEP_STATUSES.length}, minmax(0, 1fr))` }}>
        {STEP_STATUSES.map((s, i) => (
          <div
            key={s}
            role="listitem"
            data-status={s}
            aria-current={s === current ? 'step' : undefined}
            aria-label={`${s === current ? 'Current: ' : i < currentIndex ? 'Done: ' : ''}${STATUS_LABELS[s]}`}
            className={cn('h-1 rounded-sm', i <= currentIndex ? 'bg-primary' : 'bg-primary/15')}
          />
        ))}
      </div>
      <div className="grid gap-1 text-xs f-body" style={{ gridTemplateColumns: `repeat(${STEP_STATUSES.length}, minmax(0, 1fr))` }}>
        {STEP_STATUSES.map((s, i) => (
          <span key={s} className="flex flex-col gap-0.5 min-w-0">
            <span
              className={cn(
                'truncate',
                i < currentIndex && 'text-primary',
                i === currentIndex && 'text-primary font-bold',
                i > currentIndex && 'text-muted-foreground/80',
              )}
            >
              {STATUS_LABELS[s]}
            </span>
            {/* Current stage's one-line meaning — small muted text under the label (tj, review 2026-09-25) */}
            {i === currentIndex && (
              <span className="text-xs font-normal text-muted-foreground leading-snug">{STATUS_MEANINGS[s]}</span>
            )}
          </span>
        ))}
      </div>
    </div>
  )
}
