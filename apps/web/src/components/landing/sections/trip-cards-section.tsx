/**
 * `trip_cards` (FA-7.04) — "What kind of day?" and "Want more than one day?": the site's trip card
 * (STYLE §5) with the panel's words. A card that points at an offer: its button picks the offer in
 * the inquiry form (D1); a card without an offer links where the panel says, or has no button.
 *
 * Drawn as the /iceland/trips card (`TripCard dense`, design pass tj 2026-12-08): the name takes
 * the lines it needs, then "Planned by <first name>" — the guide picked on the card in the panel
 * (`guide_id`, design pass 3; not the offer's guide) — the description and the species. The card
 * never links to an offer page (experience_pages): its button opens the inquiry form with the offer
 * picked, or follows the panel's link.
 *
 * A card with a pop-up gallery or pop-up points (design pass 4) opens its pop-up on a click on the
 * photo or the name (TripDayPopup): the gallery, the points and "Ask about this day", which opens
 * the inquiry form with the card's offer picked.
 *
 * A country hub with a map (hub-maps.ts, FA-7.25) shows it between the heading and the cards.
 */
import Image from 'next/image'
import { TripCard } from '@/components/site/trip-card'
import { SALMON_CTA, buttonClass } from '@/components/site/ui'
import type { TripCardsData } from '@fa/db/shared/landing/section-types'
import { HUB_MAPS } from '../hub-maps'
import { ChooseOfferButton } from './offer-choice'
import { INQUIRY_ANCHOR, SectionHead, galleryPhotos, has, moneyText, photoUrl, type SectionContext } from './shared'
import { TripDayPopup } from './trip-day-popup'

export function renderTripCards(data: TripCardsData, ctx: SectionContext) {
  const cards = data.items
  // Next to the sidebar two columns; full width three, so two cards keep the card size (mockup).
  const map = HUB_MAPS[ctx.pageSlug]
  const columns = ctx.narrow ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'
  return {
    node: (
      <div className="flex flex-col gap-6">
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
        {map != null && (
          <Image src={map.src} width={map.width} height={map.height} alt={map.alt} unoptimized className="h-auto w-full rounded-[20px]" data-testid="hub-map" />
        )}
        <div className={`grid grid-cols-1 gap-x-5 gap-y-8 ${columns}`}>
          {cards.map((card, i) => {
            const offer = card.offer_id != null ? ctx.refs.offers[card.offer_id.toLowerCase()] : undefined
            const price = card.price_from_cents != null
              ? `From ${moneyText(card.price_from_cents, card.currency)}${has(card.price_unit) ? ` ${card.price_unit}` : ''}`
              : ''
            const cta = !has(card.cta_label)
              ? null
              : offer != null
                ? <ChooseOfferButton offerId={offer.id}>{card.cta_label}</ChooseOfferButton>
                : card.link_href != null
                  ? (
                    <a
                      href={card.link_href}
                      className={`${buttonClass.primary} inline-flex min-h-[44px] flex-none items-center px-5 text-[14.5px] font-bold`}
                      style={{ borderRadius: 10, color: '#FFFFFF', background: SALMON_CTA, textDecoration: 'none' }}
                    >
                      {card.cta_label}
                    </a>
                  )
                  : null
            const plannedBy = card.guide_id != null ? ctx.refs.guides[card.guide_id.toLowerCase()]?.firstName ?? null : null
            const popupPhotos = galleryPhotos(ctx, card.photos)
            const opens = popupPhotos.length > 0 || card.details.length > 0
            const tripCard = (
              <TripCard
                key={`${i}-${card.title}`}
                trip={{
                  slug: '',
                  name: card.title,
                  region: '',
                  cover: photoUrl(ctx, card.photo),
                  species: has(card.species) ? [card.species] : [],
                  priceText: price,
                  guideName: plannedBy,
                  href: offer != null ? `#${INQUIRY_ANCHOR}` : card.link_href,
                  tags: card.tags,
                  description: card.text,
                }}
                sizes={ctx.narrow ? '(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw' : '(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw'}
                cta={cta}
                dense
                opens={opens}
              />
            )
            if (!opens) return tripCard
            return (
              <TripDayPopup
                key={`${i}-${card.title}`}
                title={card.title}
                plannedBy={plannedBy}
                description={card.text}
                priceText={price}
                photos={popupPhotos}
                details={card.details}
                askLabel={has(card.ask_label) ? card.ask_label : null}
                offerId={offer?.id ?? null}
              >
                {tripCard}
              </TripDayPopup>
            )
          })}
        </div>
      </div>
    ),
  }
}
