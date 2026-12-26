'use client'

/**
 * The mobile bottom bar (FA-1.53; restyled in FA-1.99) — the widget's job on a 390 px screen.
 *
 * Appears once the visitor is past the hero (600 px, the figure the task fixes) and gets out
 * of the way while the inquiry section `#zapytanie` (on a multi-day page the plan form `#ask`) is on
 * screen at all — a fixed bar over the
 * form it points at would cover it. Until FA-1.99 it waited for the section to reach the top
 * three quarters of the screen, so on the way down it sat over the section's first ~80 px.
 * It also hides while the full-screen form is open: it has nothing to offer there.
 *
 * Drawn like the calculator card (cream, a sand hairline, the card's soft shadow cast
 * upwards, rounded top corners), not as a navy strip. The bottom padding clears a phone's
 * home indicator.
 *
 * Desktop never sees this: the sticky card in the right column is the same widget.
 */

import { useEffect, useState, type ReactNode } from 'react'
import { useInquiryWizardOptional } from '@/components/inquiry-wizard/inquiry-wizard'
import { CREAM, LINE, NAVY } from '@/components/site/ui'

export default function OfferMobileBar({ children }: { children: ReactNode }) {
  const [pastHero, setPastHero] = useState(false)
  const [atForm, setAtForm]     = useState(false)
  const formOpen = useInquiryWizardOptional()?.isOpen ?? false

  useEffect(() => {
    const onScroll = () => setPastHero(window.scrollY > 600)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const form = document.getElementById('zapytanie') ?? document.getElementById('ask')
    if (form == null) return

    const observer = new IntersectionObserver(entries => setAtForm(entries.some(e => e.isIntersecting)))
    observer.observe(form)
    return () => observer.disconnect()
  }, [])

  const visible = pastHero && !atForm && !formOpen

  return (
    <div
      data-testid="offer-mobile-bar"
      data-visible={visible}
      aria-hidden={!visible}
      className="fixed inset-x-0 bottom-0 z-40 flex items-center rounded-t-[20px] border border-b-0 px-4 pt-3 transition-transform duration-200 md:hidden"
      style={{
        background:    CREAM,
        borderColor:   LINE,
        color:         NAVY,
        // The card's shadow (offer-box `cardShadow`), cast upwards.
        boxShadow:     '0 -18px 44px rgba(10,46,77,.10)',
        paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
        transform:     visible ? 'translateY(0)' : 'translateY(110%)',
        // Out of the tab order while it is off-screen, so a keyboard user does not
        // land on a button nobody can see.
        visibility:    visible ? 'visible' : 'hidden',
      }}
    >
      {children}
    </div>
  )
}
