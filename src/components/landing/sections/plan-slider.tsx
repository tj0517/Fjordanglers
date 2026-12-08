'use client'

/**
 * The sample-plans slider (FA-7.08; design pass 9, tj 2026-12-08). Each plan is the site's trip card
 * — the same `TripCard dense` as "What kind of day?": photo with the kind's tag, the title, "Planned
 * by <first name>", the stay chips, the plan lines, the price, the plan's button and, when the plan
 * has an offer PDF, the expand mark and "See details", which open the PDF pop-up (PlanPdfPopup).
 *
 * Native horizontal scroll with scroll-snap (one card on a phone, two on a tablet, three on a wide
 * screen), hidden scrollbar, dots and arrows under it. The filters work: a filter shows only its kind,
 * and the slider starts again from the first plan of that kind.
 *
 * Everything drawn is text the server built (sample-plans-section.tsx); the browser gets no
 * surname and no id but the offer's, which the inquiry API checks again.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { TripCard } from '@/components/site/trip-card'
import { CREAM, MUTED, NAVY, SALMON, SALMON_CTA, buttonClass, PAGE_BG } from '@/components/site/ui'
import { plansFor, type PlanFilter, type PlanFilterKey, type SliderPlan } from '@/lib/landing/sample-plans'
import { usePlanPick } from './plan-pick'
import { PlanPdfPopup } from './plan-pdf-popup'

export type PlanSliderLabels = {
  plannedBy: string | null
  priceNote: string | null
  planCta: string | null
  ownTrip: { label: string; href: string } | null
}

const arrowIcon = (dir: 'left' | 'right') => (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {dir === 'right' ? <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></> : <><path d="M19 12H5" /><path d="m11 6-6 6 6 6" /></>}
  </svg>
)

function PlanCard({ plan, labels, formHref }: { plan: SliderPlan; labels: PlanSliderLabels; formHref: string }) {
  const { pick } = usePlanPick()
  const cta = labels.planCta == null ? null : (
    <a
      href={formHref}
      onClick={() => pick({ title: plan.title, guideFirstName: plan.guideFirstName, offerId: plan.offerId })}
      className={`${buttonClass.primary} inline-flex min-h-[44px] flex-none items-center px-5 text-[14.5px] font-bold`}
      style={{ borderRadius: 10, color: '#FFFFFF', background: SALMON_CTA, textDecoration: 'none' }}
    >
      {labels.planCta}
    </a>
  )
  const card = (
    <TripCard
      trip={{
        slug: '',
        name: plan.title,
        region: '',
        cover: plan.photo?.url ?? null,
        species: plan.chips.length > 0 ? [plan.chips.join(' · ')] : [],
        priceText: plan.price ?? '',
        guideName: plan.guideFirstName,
        href: null,
        tags: plan.tag != null ? [plan.tag] : [],
        lines: plan.lines,
      }}
      sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 90vw"
      cta={cta}
      dense
      opens={plan.pdfUrl != null}
    />
  )
  if (plan.pdfUrl == null) return card
  return <PlanPdfPopup title={plan.title} plannedBy={plan.guideFirstName} pdfUrl={plan.pdfUrl}>{card}</PlanPdfPopup>
}

/** One card's step in the track: its width plus the gap. */
function stepOf(track: HTMLElement | null): number {
  const first = track?.querySelector<HTMLElement>('[data-testid="plan-slide"]')
  if (first == null) return 0
  const second = first.nextElementSibling as HTMLElement | null
  return second != null ? second.offsetLeft - first.offsetLeft : first.offsetWidth
}

export function PlanSlider({ plans, filters, labels, formHref }: {
  plans: SliderPlan[]
  filters: PlanFilter[]
  labels: PlanSliderLabels
  formHref: string
}) {
  const [filter, setFilter] = useState<PlanFilterKey>('all')
  const [index, setIndex] = useState(0)
  const [lastStart, setLastStart] = useState(0)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const list = plansFor(plans, filter)

  const go = useCallback((i: number) => {
    const track = trackRef.current
    setIndex(i)
    track?.scrollTo?.({ left: i * stepOf(track), behavior: 'smooth' })
  }, [])

  // The card at the left edge follows the scroll (a swipe, the trackpad), not only the buttons. The
  // last index a scroll can reach depends on how many cards fit: no dot past it.
  const measure = useCallback(() => {
    const track = trackRef.current
    const step = stepOf(track)
    if (track == null || step === 0) return
    const maxIndex = Math.max(0, Math.round((track.scrollWidth - track.clientWidth) / step))
    setLastStart(maxIndex)
    setIndex(Math.min(maxIndex, Math.max(0, Math.round(track.scrollLeft / step))))
  }, [])

  // A new filter starts from its first plan.
  useEffect(() => { trackRef.current?.scrollTo?.({ left: 0 }); measure() }, [filter, measure])
  useEffect(() => {
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure])

  const current = Math.min(index, lastStart)

  return (
    <div className="flex flex-col gap-6" data-testid="plan-slider-root">
      {filters.length > 0 && (
        <div role="group" aria-label="Filter plans" className="flex flex-wrap gap-2" data-testid="plan-filters">
          {filters.map(f => {
            const on = f.key === filter
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={on}
                onClick={() => { setFilter(f.key); setIndex(0) }}
                className={`f-body min-h-[40px] px-4 text-[14.5px] font-semibold ${on ? 'b3d' : ''}`}
                style={{ borderRadius: 10, background: on ? SALMON_CTA : CREAM, color: on ? '#FFFFFF' : NAVY, border: on ? undefined : '1px solid #E3DBCE' }}
              >
                {f.label}
              </button>
            )
          })}
        </div>
      )}

      {/* A filter with no plan hides the slider instead of drawing it empty. */}
      {list.length > 0 && (
        <>
          <div
            ref={trackRef}
            onScroll={measure}
            className="-mx-1 flex snap-x snap-mandatory gap-5 overflow-x-auto px-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-roledescription="carousel"
            data-testid="plan-slider"
            data-index={current}
          >
            {list.map(plan => (
              <div
                key={plan.key}
                className="flex w-[86%] flex-none snap-start sm:w-[calc((100%-20px)/2)] lg:w-[calc((100%-40px)/3)]"
                aria-roledescription="slide"
                aria-label={plan.title}
                data-plan-kind={plan.kind}
                data-testid="plan-slide"
              >
                <PlanCard plan={plan} labels={labels} formHref={formHref} />
              </div>
            ))}
          </div>

          {labels.priceNote != null && list.some(p => p.price != null) && (
            <p className="f-body m-0 -mt-2 text-[13.5px]" style={{ color: MUTED }} data-testid="plan-price-note">{labels.priceNote}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            {lastStart > 0 ? (
              <div className="flex items-center gap-2" data-testid="plan-dots">
                {Array.from({ length: lastStart + 1 }, (_, i) => (
                  <button
                    key={`dot-${i}`}
                    type="button"
                    aria-label={`${i + 1} / ${lastStart + 1}`}
                    aria-current={i === current || undefined}
                    onClick={() => go(i)}
                    className="flex h-6 w-6 items-center justify-center"
                  >
                    <span className="block rounded-full" style={{ width: i === current ? 22 : 9, height: 9, background: i === current ? SALMON : '#C9BBA6', transition: 'width .2s' }} />
                  </button>
                ))}
              </div>
            ) : <span />}
            <div className="flex items-center gap-4">
              {labels.ownTrip != null && (
                <a href={labels.ownTrip.href} className="f-body text-[15px] font-bold" style={{ color: NAVY, textDecorationColor: SALMON, textUnderlineOffset: 3 }}>{labels.ownTrip.label}</a>
              )}
              {lastStart > 0 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous plan"
                    disabled={current === 0}
                    onClick={() => go(current - 1)}
                    className="b3d flex h-[52px] w-[52px] items-center justify-center disabled:opacity-40"
                    style={{ background: PAGE_BG, color: NAVY, borderRadius: 12 }}
                  >
                    {arrowIcon('left')}
                  </button>
                  <button
                    type="button"
                    aria-label="Next plan"
                    disabled={current >= lastStart}
                    onClick={() => go(current + 1)}
                    className="b3d flex h-[52px] w-[52px] items-center justify-center disabled:opacity-40"
                    style={{ background: SALMON_CTA, color: '#FFFFFF', borderRadius: 12 }}
                  >
                    {arrowIcon('right')}
                  </button>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
