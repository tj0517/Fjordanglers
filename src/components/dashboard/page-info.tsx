'use client'

import { useId, useState } from 'react'
import { Info, X } from 'lucide-react'

/**
 * FA-M.14 — the (i) next to a guide-panel page's heading. Tapping it opens a short banner saying what the
 * page is for; tapping it again, or the X, closes it. `children` is the page's own h1.
 */
export function PageInfo({ text, children }: { text: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const bannerId = useId()

  return (
    <>
      <div className="flex items-center gap-2.5">
        {children}
        <button type="button" onClick={() => setOpen(o => !o)}
          aria-label="About this page" aria-expanded={open} aria-controls={open ? bannerId : undefined}
          data-testid="page-info-toggle"
          className="inline-flex items-center justify-center rounded-full flex-shrink-0 w-8 h-8 transition-colors"
          style={{
            background: open ? 'rgba(10,46,77,0.12)' : 'rgba(10,46,77,0.06)',
            color: 'rgba(10,46,77,0.6)',
          }}>
          <Info size={17} strokeWidth={1.8} aria-hidden />
        </button>
      </div>
      {open && (
        <div id={bannerId} role="note" data-testid="page-info-banner"
          className="mt-3 rounded-2xl pl-4 pr-2 py-3 flex items-start gap-2"
          style={{ background: '#FDFAF7', border: '1px solid rgba(10,46,77,0.1)' }}>
          <p className="flex-1 text-sm f-body leading-relaxed pt-0.5" style={{ color: '#0A2E4D' }}>{text}</p>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close"
            className="inline-flex items-center justify-center rounded-full flex-shrink-0 w-7 h-7"
            style={{ color: 'rgba(10,46,77,0.5)' }}>
            <X size={15} strokeWidth={1.8} aria-hidden />
          </button>
        </div>
      )}
    </>
  )
}
