'use client'

/**
 * The pinned CTA bar of a page built from sections that has no sidebar (multi-day; design pass 9,
 * tj 2026-12-08). It comes in once the hero is off screen and gets out of the way while the form it
 * points at ("Plan your trip", `#ask`) is on screen at all.
 *
 *   desktop  a slim bar at the bottom of the screen: the page name and the "from" price on the left,
 *            the page's second button ("Book a call") and its main button on the right. At the bottom,
 *            not under the nav: the site nav hides and comes back on scroll, so a bar under it would
 *            jump with it, and the bottom is where the phone bar and the offer page's bar already sit.
 *   phone    the same bar with one main button (and the price, when there is one).
 *
 * The page's cream (PAGE_BG), the site's buttons with their 3D edge. Every word is the page's own
 * (the hero buttons' text from the panel); the price is the page's data.
 */
import { useEffect, useState } from 'react'
import { NAVY, PAGE_BG, SALMON_CTA, MUTED, buttonClass } from '@/components/site/ui'

type Cta = { label: string; href: string }

export function StickyCtaBar({ title, price, primary, secondary, heroId }: {
  title: string
  price: string | null
  primary: Cta
  secondary: Cta | null
  /** The hero element: the bar shows once it is off screen. */
  heroId: string
}) {
  const [pastHero, setPastHero] = useState(false)
  const [atForm, setAtForm] = useState(false)

  useEffect(() => {
    const hero = document.getElementById(heroId)
    // No observer (an old browser, jsdom): the bar stays out of the way rather than over the page.
    if (hero == null || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => setPastHero(entries.every(e => !e.isIntersecting && e.boundingClientRect.bottom < 0)))
    observer.observe(hero)
    return () => observer.disconnect()
  }, [heroId])

  useEffect(() => {
    const id = primary.href.startsWith('#') ? primary.href.slice(1) : null
    const form = id != null && id !== '' ? document.getElementById(id) : null
    if (form == null || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => setAtForm(entries.some(e => e.isIntersecting)))
    observer.observe(form)
    return () => observer.disconnect()
  }, [primary.href])

  const visible = pastHero && !atForm
  return (
    <div
      data-testid="sticky-cta-bar"
      data-visible={visible}
      aria-hidden={!visible}
      inert={!visible}
      className="fixed inset-x-0 bottom-0 z-40 transition-transform duration-200"
      style={{
        background: PAGE_BG,
        color: NAVY,
        borderTop: `1.5px solid ${NAVY}`,
        boxShadow: '0 -14px 36px rgba(10,46,77,.10)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        transform: visible ? 'translateY(0)' : 'translateY(110%)',
      }}
    >
      <div className="mx-auto flex w-full items-center justify-between gap-4 px-5 py-3 sm:px-6" style={{ maxWidth: 1200 }}>
        <div className="flex min-w-0 flex-col">
          <span className="f-display hidden truncate text-[18px] font-bold leading-tight md:block">{title}</span>
          {price != null && (
            <span className="f-body truncate text-[14.5px] font-semibold" style={{ color: MUTED }} data-testid="sticky-cta-price">{price}</span>
          )}
        </div>
        <div className="flex flex-none items-center gap-2.5">
          {secondary != null && (
            <a href={secondary.href} className={`${buttonClass.cream} hidden min-h-[44px] items-center rounded-[10px] px-5 text-[15px] font-bold md:inline-flex`} style={{ textDecoration: 'none' }} data-testid="sticky-cta-secondary">
              {secondary.label}
            </a>
          )}
          <a
            href={primary.href}
            className={`${buttonClass.primary} inline-flex min-h-[44px] items-center rounded-[10px] px-5 text-[15px] font-bold`}
            style={{ background: SALMON_CTA, color: '#FFFFFF', textDecoration: 'none' }}
            data-testid="sticky-cta-primary"
          >
            {primary.label}
          </a>
        </div>
      </div>
    </div>
  )
}
