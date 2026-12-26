'use client'

import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'

interface Props {
  dealTrackerSummary: string
  dealTracker:        React.ReactNode
  externalOffer:      React.ReactNode
}

function RowButton({ label, summary, isOpen, onClick }: {
  label: string; summary: string; isOpen: boolean; onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={isOpen}
      className="flex items-center justify-between gap-3 min-h-11 px-6 text-sm f-body text-left w-full text-foreground hover:bg-muted/40 cursor-pointer"
    >
      <span>{label}</span>
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        {summary}
        {isOpen ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
      </span>
    </button>
  )
}

/** "Internal" rows — each opens the EXISTING component inline (FA-1.32). */
export function InternalRows({ dealTrackerSummary, dealTracker, externalOffer }: Props) {
  const [open, setOpen] = useState(false)

  return (
    <section className="rounded-2xl border border-border bg-card py-2 flex flex-col">
      <p className="px-6 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground f-body">Internal</p>

      <RowButton label="Deal tracker" summary={dealTrackerSummary} isOpen={open} onClick={() => setOpen(!open)} />
      {open && <div className="px-6 pb-4">{dealTracker}</div>}

      <div className="flex items-center justify-between gap-3 min-h-11 px-6 text-sm f-body text-foreground">
        <span>External offer sent</span>
        {externalOffer}
      </div>
    </section>
  )
}
