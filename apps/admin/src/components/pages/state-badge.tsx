import type { ReactNode } from 'react'

/** A state said in words: filled when it is on the site, dashed when something is off. */
export function StateBadge({ off = false, children }: { off?: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex min-h-[22px] items-center rounded-[4px] border px-2 text-xs font-medium ${off ? 'border-dashed border-control bg-surface text-muted' : 'border-control-strong bg-selected text-primary'}`}>
      {children}
    </span>
  )
}
