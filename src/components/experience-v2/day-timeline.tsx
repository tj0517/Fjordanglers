/**
 * The day as a timeline on grain (S6 of the v2 offer page, FA-1.54) — time, title and text per row.
 * Its own file since FA-7.04, so the `timeline` section of pages built from sections draws the same
 * list (the offer page's `offer-day.tsx` is a Client Component; this one needs no state).
 * A row with no time keeps its gutter, empty.
 */
import { ON_DARK, SALMON_ON_DARK } from '@/components/site/ui'
import grain from '@/components/site/grain.module.css'
import type { DayStep } from '@/lib/experience-v2-content'

export function DayTimeline({ steps }: { steps: readonly DayStep[] }) {
  return (
    <ol className={`${grain.blur} ${grain.canyon} m-0 flex list-none flex-col rounded-[20px] px-5 py-2 sm:px-9 sm:py-3.5`} data-testid="timeline">
      {steps.map((step, i) => (
        <li
          key={`${i}-${step.title}`}
          className="flex flex-col gap-1.5 py-5 sm:flex-row sm:gap-7 sm:py-6"
          style={i < steps.length - 1 ? { borderBottom: '1px solid rgba(255,255,255,.22)' } : undefined}
        >
          <b className="flex-none pt-[3px] text-[13px] font-bold uppercase tracking-[0.06em] tabular-nums sm:w-28" style={{ color: SALMON_ON_DARK }}>{step.time}</b>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-[16.5px] font-semibold text-white" style={{ fontWeight: 700 }}>{step.title}</p>
            {step.description != null && (
              <p className="whitespace-pre-line text-[15px] leading-[1.55]" style={{ color: ON_DARK }}>
                {step.description}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}
