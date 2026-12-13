/**
 * The photo hero (docs/design/site-2026-11, "Wspólne zasady"): a photo in a frame 12 px in from the
 * edges at any width (tj, 2026-11-20), 28 px corners, under a dark gradient, with the content pinned
 * to the bottom of a 1200 px column. The fixed site nav floats over the top of it.
 *
 * Used by the guides list, the guide profile and /for-guides (`shade="side"`), and by the country hub
 * and the overview pages built from sections with the full-bleed hero (`shade="bottom"`, design
 * pass 2 batch 7) — the hub's H1 and lead text are `PHOTO_HERO_H1` / `PHOTO_HERO_LEAD`.
 */

import Image from 'next/image'
import type { CSSProperties, ReactNode } from 'react'
import { NAVY, PAGE_BG } from './ui'

const SHADES = {
  /** Left to right: the text column on the left stays readable. */
  side: 'linear-gradient(100deg, rgba(7,22,36,.86) 0%, rgba(7,22,36,.6) 55%, rgba(7,22,36,.4) 100%)',
  /** Top to bottom: the photo reads at the top, the text sits on the dark bottom (the hub). */
  bottom: 'linear-gradient(180deg, rgba(7,22,36,.18) 0%, rgba(7,22,36,.22) 38%, rgba(7,22,36,.84) 100%)',
} as const

/** The country hub's hero frame: its height and the space the fixed nav (and the breadcrumb) take on a phone. */
export const HUB_HERO = { minHeight: 640, top: 'pt-[220px] sm:pt-[120px]' } as const

/** The country hub's H1 on the photo (with `f-display`), in the site's background colour (tj 2026-12-09). */
export const PHOTO_HERO_H1: CSSProperties = {
  margin: 0, fontWeight: 700, fontSize: 'clamp(44px, 6vw, 76px)', lineHeight: 1, letterSpacing: '-.02em', color: PAGE_BG,
}
/** The country hub's lead text under the H1 (with `f-body m-0 text-[18px]`). */
export const PHOTO_HERO_LEAD: CSSProperties = { lineHeight: 1.55, color: '#EEF2F5' }

export function PhotoHero({
  image, minHeight, children, shade = 'side', focus = 'center 45%', top = 'pt-[130px]', id,
}: {
  image: string | null
  minHeight: number
  children: ReactNode
  shade?: keyof typeof SHADES
  /** CSS object-position — a page's crop point. */
  focus?: string
  /** The space above the content (Tailwind padding-top classes): the fixed nav floats there. */
  top?: string
  id?: string
}) {
  return (
    <section
      id={id}
      data-block="hero"
      className={`relative mx-auto mt-3 flex items-end overflow-hidden ${top}`}
      style={{ width: 'calc(100% - 24px)', minHeight, borderRadius: 28, paddingBottom: 'clamp(28px, 4vw, 48px)', background: NAVY }}
    >
      {image != null && (
        <Image src={image} alt="" fill priority sizes="100vw" className="object-cover" style={{ objectPosition: focus }} />
      )}
      <span aria-hidden="true" className="absolute inset-0" style={{ background: SHADES[shade] }} />
      <div className="relative mx-auto w-full px-6" style={{ maxWidth: 1200 }}>{children}</div>
    </section>
  )
}
