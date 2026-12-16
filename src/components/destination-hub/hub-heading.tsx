/**
 * The hub's eyebrow + H2 (FA-7.14) — the 2026-11 redesign's `SectionHeading`, drawing only what is
 * filled in: an empty field is never drawn, a heading included. No server code: the client trips
 * block uses it too.
 */
import type { ReactNode } from 'react'
import { Eyebrow, NAVY } from '@/components/site/ui'

/** The hub's eyebrow + H2 — the redesign's `SectionHeading`, drawing only what is filled in. */
export function HubHeading({ eyebrow, heading, dark = false, size = 34, children }: {
  eyebrow: string | null
  heading: string | null
  dark?: boolean
  size?: number
  children?: ReactNode
}) {
  if (eyebrow == null && heading == null && children == null) return null
  return (
    <div className="flex flex-col gap-[10px]">
      {eyebrow != null && <Eyebrow>{eyebrow}</Eyebrow>}
      {heading != null && (
        <h2
          className="f-display"
          style={{ margin: 0, fontWeight: 700, fontSize: `clamp(28px, 4vw, ${size}px)`, lineHeight: 1.12, letterSpacing: '-.01em', color: dark ? '#FFFFFF' : NAVY }}
        >
          {heading}
        </h2>
      )}
      {children}
    </div>
  )
}
