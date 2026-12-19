/**
 * The small pieces every page of the 2026-11 redesign repeats (docs/design/blog-hubs-2026-11 and
 * docs/design/site-2026-11, "Wspólne zasady"): eyebrow + heading, the button styles, the arrow and
 * the uppercase tag.
 */

import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import b from './buttons.module.css'

export const NAVY      = '#0A2E4D'
export const MUTED     = '#4F6275'
export const SALMON    = '#E67E50'
/**
 * The fill under white text on an orange button: white on it is 3.3:1 (on SALMON 2.8:1) (tj, 2026-11-29).
 * The one colour outside the STYLE §1 palette, kept on purpose (FA-7.03 D1, STYLE §1).
 */
export const SALMON_CTA = '#D9703F'
export const CREAM     = '#FDFAF7'
export const PAGE_BG   = '#F3EDE4'
export const LINE      = '#E3DBCE'
export const ON_DARK   = '#EEF2F5'
/** Body copy on a light surface. */
export const INK       = '#33485C'
/** The sand of tags and of the assurance strip. */
export const SAND      = '#E9DFCF'

const eyebrowStyle: CSSProperties = {
  margin: 0, fontSize: '12.5px', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase',
}

/** Eyebrow over an h2. `dark` = the block sits on a photo or navy. */
export function SectionHeading({
  eyebrow, title, dark = false, size = 34, children,
}: { eyebrow: string; title: string; dark?: boolean; size?: number; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-[10px]">
      <p className="f-body" style={{ ...eyebrowStyle, color: SALMON }}>{eyebrow}</p>
      <h2
        className="f-display"
        style={{ margin: 0, fontWeight: 700, fontSize: `clamp(28px, 4vw, ${size}px)`, lineHeight: 1.12, letterSpacing: '-.01em', color: dark ? '#FFFFFF' : NAVY }}
      >
        {title}
      </h2>
      {children}
    </div>
  )
}

/** Always the standard orange, on light and dark alike (tj 2026-12-08); `color` overrides it — the eyebrow on a salmon block is white (/for-guides "Join"). */
export function Eyebrow({ children, color }: { children: ReactNode; color?: string }) {
  return <p className="f-body" style={{ ...eyebrowStyle, color: color ?? SALMON }}>{children}</p>
}

const buttonBase: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: 46, padding: '0 20px',
  borderRadius: 10, fontSize: '14.5px', fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap',
}

/** The large size: the home hero's and the closing block's CTA. */
const buttonLarge: CSSProperties = { minHeight: 54, padding: '0 28px', fontSize: '16.5px' }

/**
 * Salmon fill, white text — the main CTA on every page. White text on a darker salmon (SALMON_CTA),
 * so the pair reaches 3:1 (tj, 2026-11-29). The 3D edge is not in the style: it comes from
 * `buttonClass.primary` (`.b3d`, navy) or `buttonClass.primaryOnDark` (`.b3d-cr`, cream), STYLE §3.
 * Exported for a CTA that has to be a plain `<a>` with its own click handler (the offer page's
 * widget opens the inquiry form instead of navigating); such an anchor takes `buttonClass.primary`.
 */
export const primaryButtonStyle: CSSProperties = {
  ...buttonBase, fontWeight: 700, background: SALMON_CTA, color: '#FFFFFF',
}

/**
 * On grain, or on a dark photo (FA-7.03 D2, which replaces the white outline of 2026-11-20): the
 * cream 3D edge and cream text. CREAM, not PAGE_BG: on SALMON_CTA it is 3.2:1, PAGE_BG only 2.9:1.
 */
const onDarkText: CSSProperties = { color: CREAM }

/** The 3D edge and hover classes (globals.css, buttons.module.css) for buttons built outside the components below. */
export const buttonClass = {
  primary:       `f-body ${b.btn} ${b.primary} b3d`,
  primaryOnDark: `f-body ${b.btn} ${b.primary} b3d-cr`,
  secondary:     `f-body ${b.btn} ${b.secondary}`,
  /** Page cream (PAGE_BG), navy outline and the navy 3D edge — a secondary button on or beside a photo. */
  cream:         `f-body ${b.btn} ${b.secondary} ${b.cream} b3d`,
  chip:          b.chip,
} as const

export function PrimaryButton({
  href, children, size = 'md', dark = false,
}: { href: string; children: ReactNode; size?: 'md' | 'lg'; dark?: boolean }) {
  const className = dark ? buttonClass.primaryOnDark : buttonClass.primary
  const style = { ...primaryButtonStyle, ...(size === 'lg' ? buttonLarge : {}), ...(dark ? onDarkText : {}) }
  // An anchor on this page ("#suggest"): a plain link, so the browser jumps and fires `hashchange` —
  // what a section listens to (the suggestion form opens on it). Next's Link changes the hash with
  // pushState, which fires nothing.
  if (href.startsWith('#')) return <a href={href} className={className} style={style}>{children}</a>
  return <Link href={href} className={className} style={style}>{children}</Link>
}

/** Cream fill, navy outline — the second button on a light surface ("All guides →"); navy on hover. */
export function SecondaryButton({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className={buttonClass.secondary} style={buttonBase}>{children}</Link>
}

/**
 * Navy fill, white text — the main button on a salmon block, where the salmon CTA would vanish
 * (/for-guides "Join"). An `http(s)` link opens in a new tab, like GhostButton's.
 */
export function NavyButton({ href, children }: { href: string; children: ReactNode }) {
  const className = `f-body ${b.btn} ${b.navy}`
  const style = { ...buttonBase, fontWeight: 700 }
  if (href.startsWith('http')) {
    return <a href={href} target="_blank" rel="noopener noreferrer" className={className} style={style}>{children}</a>
  }
  return <Link href={href} className={className} style={style}>{children}</Link>
}

/** White outline on a dark surface. External links (mailto:, wa.me) render a plain anchor. */
export function GhostButton({ href, children, external = false }: { href: string; children: ReactNode; external?: boolean }) {
  const className = `f-body ${b.btn} ${b.ghost}`
  if (external) {
    const newTab = href.startsWith('http')
    return (
      <a href={href} className={className} style={buttonBase} {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
        {children}
      </a>
    )
  }
  return <Link href={href} className={className} style={buttonBase}>{children}</Link>
}

export function Arrow() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14" /><path d="m13 6 6 6-6 6" />
    </svg>
  )
}

/** "All guides →" — the link at the right of a section heading. */
export function HeadingLink({ href, children, dark = false }: { href: string; children: ReactNode; dark?: boolean }) {
  return (
    <Link
      href={href}
      className="f-body"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 15, fontWeight: 600, color: dark ? '#FFFFFF' : NAVY, textDecoration: 'none' }}
    >
      {children}<Arrow />
    </Link>
  )
}

/** First names in visible text (STYLE §5, FA-7.03 D4) — lives in src/lib since FA-7.04. */
export { guideFirstName } from '@fa/db/shared/guide-first-name'

/** "Kristina Placko & Daryl Paskell" → "KP": the stand-in for a missing avatar. */
export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w.charAt(0).toUpperCase()).join('')
}

const TAG_BACKGROUND = { cream: CREAM, sand: SAND, salmon: SALMON } as const

/** The small uppercase label on a card photo. `salmon` is the offer page's "Gear included". */
export function Tag({ children, tone = 'cream' }: { children: ReactNode; tone?: keyof typeof TAG_BACKGROUND }) {
  return (
    <span
      className="f-body"
      style={{
        display: 'inline-block', padding: '6px 9px', borderRadius: 5, background: TAG_BACKGROUND[tone],
        color: NAVY, fontSize: '11.5px', fontWeight: 700, letterSpacing: '.07em', textTransform: 'uppercase', lineHeight: 1.1,
      }}
    >
      {children}
    </span>
  )
}
