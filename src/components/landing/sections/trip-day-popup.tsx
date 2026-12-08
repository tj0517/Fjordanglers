'use client'

/**
 * The pop-up of a "What kind of day?" card (design pass 4, tj 2026-12-08): a click on the card's
 * photo or name opens it — the card's gallery (the site's lightbox), up to four points (the water,
 * what you catch, a typical day, who it suits) and "Ask about this day", which opens the page's
 * inquiry form with the card's offer picked (the same form "Check dates" opens). Every word and
 * photo comes from the panel; a card with no gallery and no points has no pop-up.
 *
 * The card itself stays the server-drawn TripCard (`opens`): its photo and name carry
 * `data-trip-open`, and this wrapper opens the pop-up for a click on either. Never a link to an
 * offer page (experience_pages).
 */
import { useState, type MouseEvent, type ReactNode } from 'react'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import { CREAM, INK, LINE, MUTED, NAVY } from '@/components/site/ui'
import { GalleryStrip, type GalleryPhoto } from '../gallery'
import { ChooseOfferButton } from './offer-choice'

/** Set on the card's photo and name by TripCard (`opens`). */
const TRIP_OPEN_ATTR = 'data-trip-open'

export function TripDayPopup({ title, plannedBy, description, priceText, photos, details, askLabel, offerId, children }: {
  title: string
  /** The guide's first name. */
  plannedBy: string | null
  description: string | null
  priceText: string
  photos: readonly GalleryPhoto[]
  details: readonly { label: string; text: string }[]
  /** The button's words; null = no button (also when the card has no offer). */
  askLabel: string | null
  offerId: string | null
  /** The card. */
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const onCardClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest(`[${TRIP_OPEN_ATTR}]`) != null) setOpen(true)
  }

  return (
    <div onClick={onCardClick} className="contents">
      {children}
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Backdrop className="fixed inset-0 z-[9000]" style={{ background: 'rgba(10,46,77,0.55)' }} />
          <DialogPrimitive.Popup
            data-testid="trip-day-popup"
            finalFocus={false}
            className="fixed inset-x-0 bottom-0 z-[9001] flex max-h-[92dvh] flex-col overflow-hidden rounded-t-[22px] outline-none sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[min(760px,calc(100vw-48px))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[22px]"
            style={{ background: CREAM, color: NAVY, boxShadow: '0 24px 60px rgba(10,46,77,0.35)' }}
          >
            <div className="flex flex-none items-start justify-between gap-4 px-5 pb-3 pt-5 sm:px-7 sm:pt-6">
              <div className="flex min-w-0 flex-col gap-1">
                <DialogPrimitive.Title className="f-display m-0 text-[26px] font-bold leading-tight sm:text-[30px]">{title}</DialogPrimitive.Title>
                {plannedBy != null && (
                  <p className="f-body m-0 text-[14.5px] font-semibold" style={{ color: MUTED }}>
                    Planned by <span style={{ color: NAVY }}>{plannedBy}</span>
                  </p>
                )}
              </div>
              <DialogPrimitive.Close
                aria-label="Close"
                className="flex h-10 w-10 flex-none cursor-pointer items-center justify-center rounded-full outline-none transition-colors hover:bg-[#0A2E4D] hover:text-white focus-visible:ring-2 focus-visible:ring-[#0A2E4D]"
                style={{ border: `1.5px solid ${LINE}` }}
              >
                <X aria-hidden size={18} />
              </DialogPrimitive.Close>
            </div>

            {/* The gallery stays in view; only the text under it scrolls (design pass 5). */}
            {photos.length > 0 && (
              <div className="flex-none px-5 pb-4 sm:px-7">
                <GalleryStrip photos={photos} name={title} />
              </div>
            )}
            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-7" data-testid="trip-day-body">
              {description != null && (
                <DialogPrimitive.Description className="f-body m-0 text-[16px]" style={{ color: INK, lineHeight: 1.55 }}>{description}</DialogPrimitive.Description>
              )}
              {details.length > 0 && (
                <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2" data-testid="trip-day-points">
                  {details.map(d => (
                    <div key={d.label} className="flex flex-col gap-1 pt-3" style={{ borderTop: `1px solid ${LINE}` }}>
                      <dt className="f-body text-[12.5px] font-bold uppercase tracking-[0.12em]" style={{ color: MUTED }}>{d.label}</dt>
                      <dd className="f-body m-0 text-[15px]" style={{ color: INK, lineHeight: 1.5 }}>{d.text}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>

            {(priceText !== '' || (askLabel != null && offerId != null)) && (
              <div className="flex flex-none items-center justify-between gap-4 px-5 py-4 sm:px-7" style={{ borderTop: `1px solid ${LINE}` }}>
                <p className="f-body m-0 min-w-0 text-[14.5px] font-bold leading-snug sm:text-[15.5px]">{priceText}</p>
                {askLabel != null && offerId != null && (
                  // The pop-up closes first; the button then opens the form with this card's offer picked.
                  <span onClickCapture={() => setOpen(false)} data-testid="trip-day-ask" className="flex-none [&>a]:whitespace-nowrap">
                    <ChooseOfferButton offerId={offerId}>{askLabel}</ChooseOfferButton>
                  </span>
                )}
              </div>
            )}
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  )
}
