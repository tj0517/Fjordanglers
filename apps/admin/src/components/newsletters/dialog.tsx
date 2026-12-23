'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { SECTION_TITLE } from '@/components/ui/controls'

/** A window over the screen: from the bottom on a phone, in the middle on a computer. Escape closes it. */
export function Dialog({ title, onClose, busy = false, children }: { title: string; onClose: () => void; busy?: boolean; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (dialog.current?.open === false) dialog.current.showModal() }, [])
  return (
    <dialog
      ref={dialog} aria-label={title} onClose={onClose}
      onCancel={event => { if (busy) event.preventDefault() }}
      onClick={event => { if (event.target === dialog.current && !busy) onClose() }}
      className="mx-auto mb-0 mt-auto max-h-[92vh] w-full max-w-none overflow-y-auto rounded-t-card bg-surface p-0 text-primary shadow-pop backdrop:bg-scrim/70 lg:my-auto lg:max-w-[520px] lg:rounded-card"
    >
      <div className="p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className={SECTION_TITLE}>{title}</h2>
          <button type="button" aria-label="Close" disabled={busy} onClick={onClose} className="flex size-9 cursor-pointer items-center justify-center text-muted disabled:opacity-50"><X size={18} aria-hidden /></button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
