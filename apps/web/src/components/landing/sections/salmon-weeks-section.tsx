/**
 * `salmon_weeks` (FA-7.06, tj 2026-12-08) — "The salmon season": a month grid per species on grain
 * (best / in season / closed — the same data as `where_when.species`). The weeks are not shown
 * (design pass 8, tj 2026-12-08): the calendar stands alone; the stored weeks stay in the data, hidden
 * in the panel (`x-widget: 'hidden'`).
 *
 * The season only, never availability (PAGES.md rule 2): FA does not know free rods or dates, so
 * nothing here says what is free, taken or bookable. No species → nothing drawn, heading included.
 */
import grain from '@/components/site/grain.module.css'
import { MUTED, NAVY } from '@/components/site/ui'
import { MONTH_NAMES } from '@fa/db/shared/hubs/editor'
import type { SalmonWeeksData } from '@fa/db/shared/landing/section-types'
import { SectionHead, type SectionContext } from './shared'

type Rating = 'best' | 'good' | 'closed'

const RATING: Record<Rating, { colour: string; label: string }> = {
  best: { colour: NAVY, label: 'Best' },
  good: { colour: '#8FB3CF', label: 'In season' },
  closed: { colour: '#DDD3C4', label: 'Closed' },
}

export function renderSalmonWeeks(data: SalmonWeeksData, ctx: SectionContext) {
  const c = data.items[0]
  const species = (c?.species ?? []).map(sp => {
    const ratings: Rating[] = Array.from({ length: 12 }, () => 'closed')
    for (const m of sp.good_months) ratings[m - 1] = 'good'
    for (const m of sp.best_months) ratings[m - 1] = 'best'
    return { name: sp.name, ratings }
  })
  if (species.length === 0) return null

  return {
    node: (
      <div className="flex flex-col gap-5" data-testid="salmon-weeks">
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
        {species.length > 0 && (
          <div className={`${grain.blur} ${grain.finland} rounded-[20px] p-3.5`}>
            <div className="flex flex-col gap-4 overflow-x-auto rounded-[14px] px-4 py-5 sm:px-[22px]" style={{ background: 'rgba(253,250,247,.97)', color: NAVY }}>
              <div className="grid min-w-[480px] items-center gap-[5px] [grid-template-columns:96px_repeat(12,minmax(0,1fr))] sm:[grid-template-columns:120px_repeat(12,minmax(0,1fr))]">
                <span />
                {MONTH_NAMES.map(m => <span key={m} className="f-body text-center text-[12.5px]" style={{ color: MUTED }}>{m}</span>)}
                {species.map(sp => (
                  <SpeciesRow key={sp.name} name={sp.name} ratings={sp.ratings} />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {(['best', 'good', 'closed'] as const).map(r => (
                  <span key={r} className="f-body inline-flex items-center gap-2 text-[13.5px]">
                    <span aria-hidden="true" className="inline-block h-3 w-3 rounded-[3px]" style={{ background: RATING[r].colour }} />
                    {RATING[r].label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    ),
  }
}

function SpeciesRow({ name, ratings }: { name: string; ratings: Rating[] }) {
  return (
    <>
      <span className="f-body text-[14px] font-bold">{name}</span>
      {ratings.map((r, i) => (
        <span
          key={MONTH_NAMES[i]}
          role="img"
          aria-label={`${name}, ${MONTH_NAMES[i]}: ${RATING[r].label.toLowerCase()}`}
          className="block h-3 rounded-[3px]"
          style={{ background: RATING[r].colour }}
        />
      ))}
    </>
  )
}
