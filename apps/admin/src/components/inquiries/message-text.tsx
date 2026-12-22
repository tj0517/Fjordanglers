'use client'

import { useState } from 'react'

const isLong = (text: string) => text.length > 700 || text.split('\n').length > 8

/** Plain text as it was written. A long one shows its first lines until somebody opens it. */
export function MessageText({ text, collapsible }: { text: string; collapsible: boolean }) {
  const [open, setOpen] = useState(false)
  const collapses = collapsible && isLong(text)
  return (
    <>
      <p className={`whitespace-pre-wrap break-words leading-[1.55] ${collapses && !open ? 'line-clamp-6' : ''}`}>{text}</p>
      {collapses && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 cursor-pointer self-start font-semibold text-muted hover:text-primary lg:min-h-0">
          {open ? 'Show less' : 'Show more'}
        </button>
      )}
    </>
  )
}
