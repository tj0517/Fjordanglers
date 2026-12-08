'use client'

/**
 * The sample-plans slider (FA-7.08, STYLE §5 "Slider"): native horizontal scroll with scroll-snap,
 * hidden scrollbar, dots and arrows under it. Each slide is [photo | plan] (photo above the plan on
 * a phone). Under the current card the next two real cards show, shifted 20 and 40 px right and
 * down — the deck; it is gone on the last card. The filters work: a chip shows only its kind, and
 * the slider starts again from the first plan of that kind.
 *
 * Everything drawn is text the server built (sample-plans-section.tsx); the browser gets no
 * surname and no id but the offer's, which the inquiry API checks again.
 */

import Image from 'next/image'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CREAM, INK, MUTED, NAVY, SALMON, SALMON_CTA, SAND, Tag, buttonClass } from '@/components/site/ui'
import { counterText, deckOf, plansFor, type PlanFilter, type PlanFilterKey, type SliderPlan } from '@/lib/landing/sample-plans'
import { usePlanPick } from './plan-pick'

export type PlanSliderLabels = {
  plannedBy: string | null
  planHeading: string | null
  counter: string | null
  priceNote: string | null
  planCta: string | null
  ownTrip: { label: string; href: string } | null
}

const arrowIcon = (dir: 'left' | 'right') => (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {dir === 'right' ? <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></> : <><path d="M19 12H5" /><path d="m11 6-6 6 6 6" /></>}
  </svg>
)

function PlanCard({ plan, n, total, labels, formHref, hidden = false }: {
  plan: SliderPlan
  n: number
  total: number
  labels: PlanSliderLabels
  formHref: string
  hidden?: boolean
}) {
  const { pick } = usePlanPick()
  const counter = counterText(labels.counter, n, total)
  return (
    <article
      aria-hidden={hidden || undefined}
      aria-roledescription={hidden ? undefined : 'slide'}
      aria-label={hidden ? undefined : plan.title}
      data-plan-kind={plan.kind}
      className="b3d grid h-full grid-cols-1 overflow-hidden md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]"
      style={{ background: CREAM, borderRadius: 20 }}
    >
      <div className="relative min-h-[240px] md:min-h-[460px]" style={{ background: SAND }}>
        {plan.photo != null && (
          <Image src={plan.photo.url} alt={hidden ? '' : plan.photo.alt} fill sizes="(min-width: 768px) 600px, 100vw" className="object-cover" style={{ objectPosition: plan.photo.focus }} />
        )}
        {counter != null && (
          <span className="f-body absolute left-4 top-4 rounded-full px-3 py-1 text-[12.5px] font-bold" style={{ background: 'rgba(253,250,247,.92)', color: NAVY }}>{counter}</span>
        )}
        {plan.tag != null && <span className="absolute bottom-4 right-4"><Tag>{plan.tag}</Tag></span>}
      </div>
      <div className="flex flex-col gap-4 p-6 md:p-8">
        <div className="flex items-center gap-3">
          {plan.guidePhoto != null ? (
            <span className="relative h-10 w-10 flex-none overflow-hidden rounded-full">
              <Image src={plan.guidePhoto} alt="" fill sizes="40px" className="object-cover" />
            </span>
          ) : (
            <span aria-hidden="true" className="f-body flex h-10 w-10 flex-none items-center justify-center rounded-full text-[15px] font-bold" style={{ background: NAVY, color: '#FFFFFF' }}>
              {plan.guideFirstName.slice(0, 1)}
            </span>
          )}
          <span className="f-body text-[15px]" style={{ color: INK }} data-testid="planned-by">
            {labels.plannedBy != null ? `${labels.plannedBy} ` : ''}<b style={{ color: NAVY }}>{plan.guideFirstName}</b>
          </span>
        </div>
        <h3 className="f-display m-0 text-[26px] font-bold leading-[1.15]" style={{ color: NAVY }}>{plan.title}</h3>
        {plan.chips.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {plan.chips.map(c => (
              <span key={c} className="f-body rounded-full px-3 py-1 text-[13.5px] font-semibold" style={{ background: SAND, color: NAVY }}>{c}</span>
            ))}
          </div>
        )}
        {plan.lines.length > 0 && (
          <div className="flex flex-col gap-2">
            {labels.planHeading != null && (
              <p className="f-body m-0 text-[12.5px] font-bold uppercase tracking-[0.12em]" style={{ color: SALMON }}>{labels.planHeading}</p>
            )}
            <ul className="m-0 flex list-none flex-col p-0">
              {plan.lines.map((l, i) => (
                <li key={`${i}-${l.label}`} className="f-body grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2 text-[15px]" style={{ borderTop: i === 0 ? undefined : '1px solid #E3DBCE' }}>
                  <span className="font-bold" style={{ color: NAVY }}>{l.label}</span>
                  <span style={{ color: MUTED, lineHeight: 1.5 }}>{l.text}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-auto flex flex-wrap items-end justify-between gap-4 pt-2">
          {(plan.price != null || labels.priceNote != null) && (
            <p className="f-body m-0 flex flex-col">
              {plan.price != null && <span className="f-display text-[22px] font-bold" style={{ color: NAVY }}>{plan.price}</span>}
              {labels.priceNote != null && <span className="text-[13.5px]" style={{ color: MUTED }}>{labels.priceNote}</span>}
            </p>
          )}
          {labels.planCta != null && !hidden && (
            <a
              href={formHref}
              onClick={() => pick({ title: plan.title, guideFirstName: plan.guideFirstName, offerId: plan.offerId })}
              className={`${buttonClass.primary} inline-flex min-h-[44px] flex-none items-center px-5 text-[14.5px] font-bold`}
              style={{ borderRadius: 10, color: '#FFFFFF', background: SALMON_CTA, textDecoration: 'none' }}
            >
              {labels.planCta}
            </a>
          )}
        </div>
      </div>
    </article>
  )
}

export function PlanSlider({ plans, filters, labels, formHref }: {
  plans: SliderPlan[]
  filters: PlanFilter[]
  labels: PlanSliderLabels
  formHref: string
}) {
  const [filter, setFilter] = useState<PlanFilterKey>('all')
  const [index, setIndex] = useState(0)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const list = plansFor(plans, filter)

  const go = useCallback((i: number) => {
    const track = trackRef.current
    setIndex(i)
    track?.scrollTo?.({ left: i * track.clientWidth, behavior: 'smooth' })
  }, [])

  // The card in view follows the scroll (a swipe, the trackpad), not only the buttons.
  const onScroll = useCallback(() => {
    const track = trackRef.current
    if (track == null || track.clientWidth === 0) return
    setIndex(Math.min(list.length - 1, Math.max(0, Math.round(track.scrollLeft / track.clientWidth))))
  }, [list.length])

  // A new filter starts from its first plan.
  useEffect(() => { trackRef.current?.scrollTo?.({ left: 0 }) }, [filter])

  const deck = deckOf(list, index)
  const current = Math.min(index, Math.max(0, list.length - 1))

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
                className={`f-body min-h-[40px] rounded-full px-4 text-[14.5px] font-semibold ${on ? 'b3d' : ''}`}
                style={{ background: on ? SALMON_CTA : CREAM, color: on ? '#FFFFFF' : NAVY, border: on ? undefined : '1px solid #E3DBCE' }}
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
          <div className="relative" style={{ paddingRight: deck.length * 20, paddingBottom: deck.length * 20 }} data-testid="plan-slider" data-index={current}>
            {/* The deck: the next real cards, behind the current one (presentational only). */}
            {deck.map((plan, k) => (
              <div
                key={`deck-${plan.key}`}
                aria-hidden="true"
                data-testid="plan-deck-card"
                className="pointer-events-none absolute left-0 top-0"
                style={{ transform: `translate(${(k + 1) * 20}px, ${(k + 1) * 20}px)`, zIndex: 2 - k, right: deck.length * 20, bottom: deck.length * 20, opacity: 1 - (k + 1) * 0.12 }}
              >
                <PlanCard plan={plan} n={current + k + 2} total={list.length} labels={labels} formHref={formHref} hidden />
              </div>
            ))}
            <div
              ref={trackRef}
              onScroll={onScroll}
              className="relative flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              style={{ zIndex: 3 }}
              aria-roledescription="carousel"
              aria-label={labels.planHeading ?? undefined}
            >
              {list.map((plan, i) => (
                <div key={plan.key} className="w-full flex-none snap-start" data-testid="plan-slide">
                  <PlanCard plan={plan} n={i + 1} total={list.length} labels={labels} formHref={formHref} />
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2" data-testid="plan-dots">
              {list.map((plan, i) => (
                <button
                  key={`dot-${plan.key}`}
                  type="button"
                  aria-label={`${i + 1} / ${list.length}`}
                  aria-current={i === current || undefined}
                  onClick={() => go(i)}
                  className="flex h-6 w-6 items-center justify-center"
                >
                  <span className="block rounded-full" style={{ width: i === current ? 22 : 9, height: 9, background: i === current ? SALMON : '#C9BBA6', transition: 'width .2s' }} />
                </button>
              ))}
            </div>
            <div className="flex items-center gap-4">
              {labels.ownTrip != null && (
                <a href={labels.ownTrip.href} className="f-body text-[15px] font-bold" style={{ color: NAVY, textDecorationColor: SALMON, textUnderlineOffset: 3 }}>{labels.ownTrip.label}</a>
              )}
              <button
                type="button"
                aria-label="Previous plan"
                disabled={current === 0}
                onClick={() => go(current - 1)}
                className="b3d flex h-[52px] w-[52px] items-center justify-center disabled:opacity-40"
                style={{ background: CREAM, color: NAVY, borderRadius: 12 }}
              >
                {arrowIcon('left')}
              </button>
              <button
                type="button"
                aria-label="Next plan"
                disabled={current >= list.length - 1}
                onClick={() => go(current + 1)}
                className="b3d flex h-[52px] w-[52px] items-center justify-center disabled:opacity-40"
                style={{ background: SALMON_CTA, color: '#FFFFFF', borderRadius: 12 }}
              >
                {arrowIcon('right')}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
