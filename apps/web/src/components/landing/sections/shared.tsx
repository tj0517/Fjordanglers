/**
 * What every section component of a page built from sections shares (FA-7.04): the context the
 * registry hands it, the heading block, money as text, and the "is this text empty" rule.
 */
import type { LandingRefs } from '@fa/db/shared/landing/page'
import { getHubCountries, getHubForSlug } from '@fa/db/shared/destinations'
import { currencySymbol, formatCents } from '@fa/db/shared/format-price'
import { landingPhotoUrl } from '@fa/db/shared/landing/photo'
import { Eyebrow, INK, NAVY, ON_DARK } from '@/components/site/ui'

/** The inquiry form's anchor: the page's CTA, the trip cards and the v2 bottom bar point at it. */
export const INQUIRY_ANCHOR = 'zapytanie'

/** The page hub's one country (`iceland/day-trips` → "Iceland"), or null for a hub of several. */
export function hubCountry(pageSlug: string): string | null {
  const hub = getHubForSlug(pageSlug.split('/')[0] ?? '')
  const countries = hub == null ? [] : getHubCountries(hub)
  return countries.length === 1 ? countries[0]! : null
}

/** The review section's anchor: the rating in the trust strip and the sidebar links to it (design pass 3). */
export const REVIEWS_ANCHOR = 'reviews'

export type SectionContext = {
  refs: LandingRefs
  supabaseUrl: string
  /** The section sits in the column next to the sidebar: grids stop at two columns. */
  narrow: boolean
  /** The section's background is grain: text is white. */
  dark: boolean
  /** The admin preview: warnings an admin needs are drawn; the public gets nothing. */
  preview: boolean
  /** The signed link a preview was opened with (FA-A.30); absent for an admin's session. */
  previewLink?: string
  /** The page's CTA from its settings (the sidebar's button). */
  cta: { label: string; href: string } | null
  /** `iceland/day-trips` — the value the inquiry form sends as `page_slug`. */
  pageSlug: string
}

/** '' and whitespace-only count as empty: an empty field is never drawn (PAGES.md). */
export function has(value: string | null | undefined): value is string {
  return value != null && value.trim() !== ''
}

/** A photo field of an item → its public URL, or null. */
export function photoUrl(ctx: SectionContext, photo: { path: string } | null): string | null {
  return photo == null ? null : landingPhotoUrl(ctx.supabaseUrl, photo.path)
}

/** A panel photo list → the gallery's photos with URLs (design pass 4). Alt text is required by the photo schema. */
export function galleryPhotos(
  ctx: SectionContext,
  photos: readonly { path: string; alt: string; focus: string }[],
): { url: string; alt: string; focus: string }[] {
  return photos.map(p => ({ url: landingPhotoUrl(ctx.supabaseUrl, p.path), alt: p.alt, focus: p.focus }))
}

/** "$1,000" — integer cents + currency (CLAUDE.md rule 6), the offer page's format. */
export function moneyText(cents: number, currency: string): string {
  return formatCents(cents, currency)
}

/** "$1,000–1,500": a range in one currency, the symbol once. */
export function moneyRangeText(fromCents: number, toCents: number, currency: string): string {
  const to = formatCents(toCents, currency)
  const symbol = currencySymbol(currency)
  return `${formatCents(fromCents, currency)}–${to.startsWith(symbol) ? to.slice(symbol.length) : to}`
}

/** Eyebrow, H2 and subtitle — each only when filled; nothing at all when all three are empty. */
export function SectionHead({ eyebrow, heading, subtitle, dark = false }: {
  eyebrow?: string | null
  heading?: string | null
  subtitle?: string | null
  dark?: boolean
}) {
  if (!has(eyebrow) && !has(heading) && !has(subtitle)) return null
  return (
    <div className="flex max-w-[720px] flex-col gap-2.5">
      {has(eyebrow) && <Eyebrow>{eyebrow}</Eyebrow>}
      {has(heading) && (
        <h2
          className="f-display"
          style={{ margin: 0, fontWeight: 700, fontSize: 'clamp(28px, 4vw, 34px)', lineHeight: 1.12, letterSpacing: '-.01em', color: dark ? '#FFFFFF' : NAVY }}
        >
          {heading}
        </h2>
      )}
      {has(subtitle) && (
        <p className="f-body m-0 text-[16.5px]" style={{ lineHeight: 1.55, color: dark ? ON_DARK : INK }}>{subtitle}</p>
      )}
    </div>
  )
}
