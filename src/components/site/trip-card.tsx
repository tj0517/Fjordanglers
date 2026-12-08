/**
 * The trip card (STYLE §5 "Karta tripu") — one component for the hub, the home page, the offer page's "More trips" and the
 * guide profile (docs/design/site-2026-11/README.md). Photo with the region tag, name, species, the
 * guide when the caller passes one (the offer page's "More trips", tj 2026-11-17) — a link to the
 * guide's profile only when the caller also passes a checked slug (under a blog article, FA-1.97), the price
 * exactly as the offer page prints it, and "View trip" with the navy 3D edge; the card itself has no
 * frame (its main content is the photo, STYLE §3). Every card is the same height (tj,
 * 2026-11-18): the name is cut at two lines, species, guide and price at one, and the species line
 * keeps its height when a page lists none.
 *
 * `onClick` is for the caller's analytics (the hub counts `hub_card_click`); a server page leaves it out.
 */

import Image from 'next/image'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Maximize2 } from 'lucide-react'
import type { HubOffer } from '@/lib/supabase/queries'
import { CREAM, INK, MUTED, NAVY, SALMON, SALMON_CTA, Tag, buttonClass, guideFirstName } from './ui'

export type TripCardData = {
  slug:      string
  name:      string
  region:    string
  cover:     string | null
  species:   readonly string[]
  priceText: string
  /** Optional: a card without it draws no guide line. Shown by first name (`guideFirstName`, FA-7.03 D4). */
  guideName?: string | null
  /**
   * Optional: the guide's slug when the caller has checked that the profile is public
   * (`publicGuideSlug`). With it the guide line links to `/guides/<slug>`; without it the line stays
   * text. Only the cards under a blog article pass it (FA-1.97, tj).
   */
  guideSlug?: string | null
  /**
   * FA-7.04 — a card of a page built from sections, whose every word comes from the panel. All
   * optional; a card without them is the card above, unchanged.
   *   href         where the photo links: replaces `/experiences/<slug>`; null = the photo links nowhere
   *   tags         the tags on the photo, in place of the region
   *   description  a paragraph under the name
   *   meta         a line under the species ("1 day · hotel pickup")
   */
  href?:        string | null
  tags?:        readonly string[]
  description?: string | null
  meta?:        string | null
  /**
   * Design pass 9: short labelled lines under the description on the dense card (a sample plan's
   * "Base / Food / Fishing"). Omitted or empty = none.
   */
  lines?:       readonly { label: string; text: string }[]
}

/** The photo's `sizes` on the hub, the home page and the offer page's "More trips". */
const DEFAULT_PHOTO_SIZES = '(min-width: 1024px) 280px, (min-width: 640px) 50vw, 100vw'

/** `sizes`: a page whose grid is not the hub's passes its own, so next/image picks a sharp enough file (/trips). */
export function TripCard({
  trip, priority = false, onClick, sizes = DEFAULT_PHOTO_SIZES, cta, dense = false, opens = false,
}: {
  trip: TripCardData
  priority?: boolean
  onClick?: () => void
  sizes?: string
  /** FA-7.04: the card's own button in place of "View trip"; null = no button. Omitted = "View trip". */
  cta?: ReactNode
  /**
   * The /iceland/trips card (mockup iceland-trips.html; design pass, tj 2026-12-08), for pages built
   * from sections: the name takes the lines it needs instead of a fixed two, and under the description
   * "Planned by <guide>", then the species — no meta line (design passes 2–3). Empty lines are not drawn.
   */
  dense?: boolean
  /**
   * Design pass 4: the card opens a pop-up (landing/sections/trip-day-popup) — its photo and name
   * become buttons marked `data-trip-open`, which the pop-up's wrapper listens for. The photo is then
   * no link.
   */
  opens?: boolean
}) {
  const href = trip.href !== undefined ? trip.href : `/experiences/${trip.slug}`
  const tags = trip.tags ?? (trip.region.trim() !== '' ? [trip.region] : [])

  const photo = (
    <>
      {trip.cover != null && (
        <Image src={trip.cover} alt="" fill priority={priority} sizes={sizes} className="object-cover" />
      )}
      {tags.length > 0 && (
        <span className="absolute bottom-3 right-3 flex flex-wrap justify-end gap-1.5">
          {tags.map(tag => <Tag key={tag}>{tag}</Tag>)}
        </span>
      )}
    </>
  )
  const photoStyle = { borderRadius: 16, aspectRatio: '8 / 7', background: trip.cover == null ? NAVY : CREAM }

  return (
    <article id={trip.slug === '' ? undefined : trip.slug} className="flex scroll-mt-24 flex-col gap-[14px]">
      {opens ? (
        <button type="button" data-trip-open="" className="group relative block w-full cursor-pointer overflow-hidden p-0 text-left" style={photoStyle} tabIndex={-1} aria-hidden="true">
          {photo}
          {/* The card opens (design pass 5): an expand mark on the photo, top right. */}
          <span
            className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full transition-colors group-hover:bg-[#0A2E4D] group-hover:text-white"
            style={{ background: CREAM, color: NAVY, boxShadow: '0 2px 8px rgba(10,46,77,0.25)' }}
            data-testid="trip-card-opens"
          >
            <Maximize2 aria-hidden size={16} strokeWidth={2.4} />
          </span>
        </button>
      ) : href != null ? (
        <Link href={href} onClick={onClick} className="relative block overflow-hidden" style={photoStyle} tabIndex={-1} aria-hidden="true">
          {photo}
        </Link>
      ) : (
        <div className="relative block overflow-hidden" style={photoStyle} aria-hidden="true">{photo}</div>
      )}
      <h3
        className="f-display line-clamp-2"
        title={trip.name}
        style={{ margin: 0, fontWeight: 700, fontSize: dense ? 24 : 26, lineHeight: 1.15, letterSpacing: '-.01em', color: NAVY, height: dense ? undefined : 60 }}
      >
        {opens ? (
          <button
            type="button"
            data-trip-open=""
            aria-haspopup="dialog"
            className="cursor-pointer p-0 text-left underline-offset-4 outline-none hover:underline focus-visible:underline"
            style={{ font: 'inherit', color: 'inherit', textDecorationColor: NAVY }}
          >
            {trip.name}
          </button>
        ) : trip.name}
      </h3>
      {dense ? <DenseDetails trip={trip} /> : (
        <>
          {trip.description != null && trip.description.trim() !== '' && (
            <p className="f-body m-0 -mt-1 text-[15.5px]" style={{ color: MUTED, lineHeight: 1.5 }}>{trip.description}</p>
          )}
          <p className="f-body m-0 h-[22px] truncate text-[14.5px] font-semibold" style={{ color: NAVY, lineHeight: '22px' }} title={trip.species.join(', ') || undefined}>
            {trip.species.join(', ')}
          </p>
          {trip.meta != null && trip.meta.trim() !== '' && (
            <p className="f-body m-0 -mt-2 truncate text-[14.5px]" style={{ color: MUTED }}>{trip.meta}</p>
          )}
          {trip.guideName != null && trip.guideName.trim() !== '' && (
            <p className="f-body m-0 -mt-2 truncate text-[14.5px]" style={{ color: MUTED }} data-testid="trip-card-guide">
              Guide:{' '}
              {trip.guideSlug != null && trip.guideSlug !== '' ? (
                <Link href={`/guides/${trip.guideSlug}`} style={{ color: NAVY, textDecoration: 'underline', textDecorationColor: SALMON, textUnderlineOffset: 3 }}>
                  {guideFirstName(trip.guideName)}
                </Link>
              ) : guideFirstName(trip.guideName)}
            </p>
          )}
        </>
      )}
      {opens ? (
        // Design pass 5: a card that opens has two buttons — its own CTA and "See details" (the
        // pop-up) — on one row under the price, so both fit on a phone without squeezing the price.
        <div className="mt-auto flex flex-col gap-3">
          <p className="f-body m-0 min-w-0 truncate text-[15px] font-bold" style={{ color: NAVY }} title={trip.priceText} data-testid="hub-card-price">
            {trip.priceText}
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            {cta}
            <button
              type="button"
              data-trip-open=""
              aria-haspopup="dialog"
              data-testid="trip-card-details"
              className={`${buttonClass.cream} inline-flex min-h-[44px] flex-none items-center gap-1.5 px-4 text-[14.5px] font-bold`}
              style={{ borderRadius: 10 }}
            >
              <Maximize2 aria-hidden size={15} strokeWidth={2.4} />
              See details
            </button>
          </div>
        </div>
      ) : (
      <div className="mt-auto flex items-center justify-between gap-3">
        <p className="f-body m-0 min-w-0 truncate text-[15px] font-bold" style={{ color: NAVY }} title={trip.priceText} data-testid="hub-card-price">
          {trip.priceText}
        </p>
        {cta !== undefined ? cta : href != null && (
          <Link
            href={href}
            onClick={onClick}
            className={`${buttonClass.primary} inline-flex min-h-[44px] flex-none items-center px-5 text-[14.5px] font-bold`}
            style={{ borderRadius: 10, color: '#FFFFFF', background: SALMON_CTA, textDecoration: 'none' }}
          >
            View trip
          </Link>
        )}
      </div>
      )}
    </article>
  )
}

/**
 * The dense card's text (`dense`): "Planned by <first name>" under the title (design pass 3), the
 * description, then the species. No meta line on the dense card (design pass 2).
 */
function DenseDetails({ trip }: { trip: TripCardData }) {
  const species = trip.species.join(', ')
  return (
    <>
      {trip.guideName != null && trip.guideName.trim() !== '' && (
        <p className="f-body m-0 -mt-2 text-[14.5px] font-semibold" style={{ color: MUTED }} data-testid="trip-card-planned-by">
          Planned by <span style={{ color: NAVY }}>{guideFirstName(trip.guideName)}</span>
        </p>
      )}
      {trip.description != null && trip.description.trim() !== '' && (
        <p className="f-body m-0 -mt-1.5 text-[15.5px]" style={{ color: INK, lineHeight: 1.5 }}>{trip.description}</p>
      )}
      {species !== '' && (
        <p className="f-body m-0 truncate text-[14.5px] font-semibold" style={{ color: NAVY }} title={species}>{species}</p>
      )}
      {trip.lines != null && trip.lines.length > 0 && (
        <dl className="m-0 flex flex-col" data-testid="trip-card-lines">
          {trip.lines.map((l, i) => (
            <div key={`${i}-${l.label}`} className="f-body grid grid-cols-[84px_minmax(0,1fr)] gap-3 py-1.5 text-[14.5px]" style={{ borderTop: i === 0 ? undefined : '1px solid #E3DBCE' }}>
              <dt className="font-bold" style={{ color: NAVY }}>{l.label}</dt>
              <dd className="m-0" style={{ color: MUTED, lineHeight: 1.45 }}>{l.text}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  )
}

/** A hub offer as a card: the first gallery photo, else the hero. */
export function tripCardFromOffer(offer: HubOffer): TripCardData {
  return {
    slug:      offer.page.slug,
    name:      offer.page.experience_name,
    region:    offer.page.region,
    cover:     offer.page.gallery_image_urls[0] ?? offer.page.hero_image_url,
    species:   offer.targetSpecies,
    priceText: offer.priceText,
  }
}
