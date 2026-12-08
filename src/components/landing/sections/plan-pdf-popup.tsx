'use client'

/**
 * The pop-up of a sample plan's card (design pass 9, tj 2026-12-08): the plan's full offer, as the
 * PDF uploaded in the panel ("Offer PDF"). A click on the card's photo, name or "See details" (the
 * TripCard's `data-trip-open` marks) opens it.
 *
 *   desktop  the PDF in the browser's own viewer (an iframe), "Download PDF" under it
 *   phone    no embed (phones do not show a PDF inside a page well): "Open the PDF" in a new tab
 *            and "Download PDF"
 *
 * A plan without a PDF has no pop-up and no "See details" (the caller does not wrap it).
 */
import { useState, type MouseEvent, type ReactNode } from 'react'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { Download, ExternalLink, X } from 'lucide-react'
import { CREAM, LINE, MUTED, NAVY, SALMON_CTA, buttonClass } from '@/components/site/ui'

export function PlanPdfPopup({ title, plannedBy, pdfUrl, children }: {
  title: string
  plannedBy: string | null
  pdfUrl: string
  /** The card. */
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const onCardClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest('[data-trip-open]') != null) setOpen(true)
  }
  // Supabase Storage serves the object as an attachment with `?download=<file name>`.
  const fileName = `${title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'offer'}.pdf`
  const downloadUrl = `${pdfUrl}?download=${encodeURIComponent(fileName)}`

  return (
    <div onClick={onCardClick} className="contents">
      {children}
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Backdrop className="fixed inset-0 z-[9000]" style={{ background: 'rgba(10,46,77,0.55)' }} />
          <DialogPrimitive.Popup
            data-testid="plan-pdf-popup"
            finalFocus={false}
            className="fixed inset-x-0 bottom-0 z-[9001] flex max-h-[92dvh] flex-col overflow-hidden rounded-t-[22px] outline-none sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-[90dvh] sm:w-[min(960px,calc(100vw-48px))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[22px]"
            style={{ background: CREAM, color: NAVY, boxShadow: '0 24px 60px rgba(10,46,77,0.35)' }}
          >
            <div className="flex flex-none items-start justify-between gap-4 px-5 pb-3 pt-5 sm:px-7 sm:pt-6">
              <div className="flex min-w-0 flex-col gap-1">
                <DialogPrimitive.Title className="f-display m-0 text-[24px] font-bold leading-tight sm:text-[28px]">{title}</DialogPrimitive.Title>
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

            {/* Desktop: the browser's own PDF viewer. */}
            <div className="hidden min-h-0 flex-1 px-7 sm:block">
              <iframe src={pdfUrl} title={`${title} — the offer (PDF)`} className="h-full w-full rounded-xl" style={{ border: `1px solid ${LINE}`, background: '#FFFFFF' }} data-testid="plan-pdf-frame" />
            </div>
            {/* Phone: no embed — the PDF opens in a new tab. */}
            <p className="f-body m-0 px-5 pb-2 text-[15px] sm:hidden" style={{ color: MUTED, lineHeight: 1.5 }}>
              The full offer for this plan is a PDF: the days, the water, where you stay and the price.
            </p>

            <div className="flex flex-none flex-wrap items-center gap-2.5 px-5 py-4 sm:justify-end sm:px-7" style={{ borderTop: `1px solid ${LINE}` }}>
              <a
                href={pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`${buttonClass.primary} inline-flex min-h-[44px] items-center gap-2 px-5 text-[14.5px] font-bold sm:hidden`}
                style={{ borderRadius: 10, color: '#FFFFFF', background: SALMON_CTA, textDecoration: 'none' }}
                data-testid="plan-pdf-open"
              >
                <ExternalLink aria-hidden size={16} />Open the PDF
              </a>
              <a
                href={downloadUrl}
                className={`${buttonClass.cream} inline-flex min-h-[44px] items-center gap-2 px-5 text-[14.5px] font-bold`}
                style={{ borderRadius: 10, textDecoration: 'none' }}
                data-testid="plan-pdf-download"
              >
                <Download aria-hidden size={16} />Download PDF
              </a>
            </div>
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  )
}
