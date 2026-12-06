'use client'

/**
 * The slider (STYLE §5): a native horizontal scroll with snap points and no visible scrollbar,
 * dots and two square arrows under it. ← is cream, → orange, both with the navy 3D edge (§3, §5).
 * The slides come in as children; the slider knows nothing about what is on them.
 */

import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { CREAM, LINE, NAVY, SALMON_CTA, buttonClass } from './ui'

function Chevron({ direction }: { direction: 'prev' | 'next' }) {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      {direction === 'prev' ? <path d="m15 6-6 6 6 6" /> : <path d="m9 6 6 6-6 6" />}
    </svg>
  )
}

/** The 52×52 square arrow. Exported for a page that drives its own scroll (FA-7.08's deck). */
export function SliderArrow({ direction, onClick, disabled = false, label }: {
  direction: 'prev' | 'next'
  onClick: () => void
  disabled?: boolean
  label: string
}) {
  const next = direction === 'next'
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`${next ? buttonClass.primary : 'b3d'} inline-flex h-[52px] w-[52px] flex-none items-center justify-center disabled:opacity-40`}
      style={{ borderRadius: 12, background: next ? SALMON_CTA : CREAM, color: next ? '#FFFFFF' : NAVY, cursor: disabled ? 'default' : 'pointer' }}
    >
      <Chevron direction={direction} />
    </button>
  )
}

export function Slider({ label, children, slideClassName = 'w-[85%] sm:w-[calc(50%-10px)] lg:w-[calc(33.333%-14px)]' }: {
  /** The region's accessible name ("Example plans"). */
  label: string
  children: ReactNode
  /** The width of one slide, as Tailwind classes. */
  slideClassName?: string
}) {
  const slides = Children.toArray(children)
  const track = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)

  const slideAt = useCallback((i: number) => track.current?.children.item(i) as HTMLElement | null, [])

  const go = useCallback((i: number) => {
    const el = track.current
    const slide = slideAt(Math.max(0, Math.min(slides.length - 1, i)))
    if (el == null || slide == null) return
    el.scrollTo({ left: slide.offsetLeft - el.offsetLeft, behavior: 'smooth' })
  }, [slideAt, slides.length])

  useEffect(() => {
    const el = track.current
    if (el == null) return
    const onScroll = () => {
      let nearest = 0
      let best = Infinity
      for (let i = 0; i < el.children.length; i++) {
        const d = Math.abs((el.children[i] as HTMLElement).offsetLeft - el.offsetLeft - el.scrollLeft)
        if (d < best) { best = d; nearest = i }
      }
      // At the right end the last slides cannot reach the left edge: count the end as the last one.
      if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 2) nearest = el.children.length - 1
      setActive(nearest)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <section aria-roledescription="carousel" aria-label={label} className="flex flex-col gap-5">
      <div ref={track} className="no-scrollbar flex snap-x snap-mandatory gap-5 overflow-x-auto" style={{ scrollPaddingLeft: 0 }}>
        {slides.map((slide, i) => (
          <div key={i} className={`${slideClassName} flex-none snap-start`} aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}`}>
            {slide}
          </div>
        ))}
      </div>
      {slides.length > 1 && (
        <div className="flex items-center justify-between gap-4">
          <div className="flex gap-2" role="group" aria-label="Choose a slide">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => go(i)}
                aria-label={`Slide ${i + 1}`}
                aria-current={i === active ? 'true' : undefined}
                className="h-[10px] rounded-full transition-all"
                style={{ width: i === active ? 26 : 10, background: i === active ? NAVY : LINE }}
              />
            ))}
          </div>
          <div className="flex gap-3">
            <SliderArrow direction="prev" label="Previous" onClick={() => go(active - 1)} disabled={active === 0} />
            <SliderArrow direction="next" label="Next" onClick={() => go(active + 1)} disabled={active === slides.length - 1} />
          </div>
        </div>
      )}
    </section>
  )
}
