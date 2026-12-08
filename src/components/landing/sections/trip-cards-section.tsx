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
 */
import { TripCard } from '@/components/site/trip-card'
import { SALMON_CTA, buttonClass } from '@/components/site/ui'
import type { TripCardsData } from '@/lib/landing/section-types'
import { ChooseOfferButton } from './offer-choice'
import { INQUIRY_ANCHOR, SectionHead, has, moneyText, photoUrl, type SectionContext } from './shared'

export function renderTripCards(data: TripCardsData, ctx: SectionContext) {
  const cards = data.items
  // Next to the sidebar two columns; full width three, so two cards keep the card size (mockup).
  const columns = ctx.narrow ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'
  return {
    node: (
      <div className="flex flex-col gap-6">
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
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
            return (
              <TripCard
                key={`${i}-${card.title}`}
                trip={{
                  slug: '',
                  name: card.title,
                  region: '',
                  cover: photoUrl(ctx, card.photo),
                  species: has(card.species) ? [card.species] : [],
                  priceText: price,
                  guideName: card.guide_id != null ? ctx.refs.guides[card.guide_id.toLowerCase()]?.firstName ?? null : null,
                  href: offer != null ? `#${INQUIRY_ANCHOR}` : card.link_href,
                  tags: card.tags,
                  description: card.text,
                }}
                sizes={ctx.narrow ? '(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw' : '(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw'}
                cta={cta}
                dense
              />
            )
          })}
        </div>
      </div>
    ),
  }
}
