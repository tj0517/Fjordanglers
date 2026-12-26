/**
 * `offer_summary` (FA-7.04) — the price box of a trip page: the "From" price, the page's button and the
 * three points under it. From md it is the sidebar that runs next to the sections after it; on a phone
 * it stands once at the top of the page, under the hero (FA-7.25), and the bottom bar of the v2 offer
 * page (`OfferMobileBar`) follows further down.
 *
 * The three points are the same in every price box, so they live here and not in the panel (FA-7.25,
 * tj 2026-12-26). The rating of the review the page shows (its `testimonial` section) stands above
 * them and never takes one's place; it links to the page's review section (#reviews).
 *
 * No availability, no calculator (PAGES.md rule 2): a price "from", set in the panel, and a button
 * that opens the inquiry form. A trip whose price is not known says "Price on request".
 */
import { ShieldCheck } from 'lucide-react'
import grain from '@/components/site/grain.module.css'
import { CREAM, INK, MUTED, NAVY, ON_DARK, SALMON } from '@/components/site/ui'
import type { Testimonial } from '@fa/db/testimonials'
import type { OfferSummaryData } from '@fa/db/shared/landing/section-types'
import { FormLink } from './offer-choice'
import { REVIEWS_ANCHOR, has, moneyText, type SectionContext } from './shared'

type Summary = OfferSummaryData['items'][number]

/** The three points under the button of every price box: the one place they are written. */
export const PRICE_BOX_POINTS = [
  'Free, non-binding inquiry',
  'Reply within 24 h, personalised offer in a few days',
  'Deposit only after your guide confirms the date',
] as const

function PriceLine({ s }: { s: Summary }) {
  return (
    <span className="f-display font-bold" style={{ fontSize: 30, lineHeight: 1.1, color: '#FFFFFF' }} data-testid="price-box-price">
      {s.price_from_cents == null ? 'Price on request' : <>
        From {moneyText(s.price_from_cents, s.currency)}
        {has(s.price_unit) && <span className="f-body text-[15px] font-semibold" style={{ color: ON_DARK }}> {s.price_unit}</span>}
      </>}
    </span>
  )
}

/** The phone's bottom bar: the price and its unit on two lines — the button needs the width. */
function CompactPrice({ s }: { s: Summary }) {
  if (s.price_from_cents == null) return null
  return (
    <span className="flex min-w-0 flex-col">
      <span className="f-display truncate text-[20px] font-bold leading-tight" style={{ color: NAVY }}>From {moneyText(s.price_from_cents, s.currency)}</span>
      {has(s.price_unit) && <span className="f-body truncate text-[13.5px] font-semibold" style={{ color: MUTED }}>{s.price_unit}</span>}
    </span>
  )
}

function Stars({ rating }: { rating: number }) {
  const n = Math.max(0, Math.min(5, Math.round(rating)))
  return (
    <span role="img" aria-label={`${n} out of 5`} className="inline-flex gap-[3px]">
      {Array.from({ length: n }, (_, i) => (
        <svg key={i} aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill={SALMON}>
          <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8L12 2.5z" />
        </svg>
      ))}
    </span>
  )
}

/**
 * One angler's rating, named as such (not an average), as in the home hero; "on Trustpilot" when the
 * review came from there.
 */
function RatingItem({ testimonial }: { testimonial: Testimonial & { rating: number } }) {
  return (
    <li className="inline-flex items-center gap-2" data-testid="trust-rating">
      <a href={`#${REVIEWS_ANCHOR}`} className="inline-flex items-center gap-2" style={{ color: 'inherit', textDecoration: 'none' }}>
        <Stars rating={testimonial.rating} />
        <span style={{ textDecoration: 'underline', textDecorationColor: 'rgba(10,46,77,.25)', textUnderlineOffset: 3 }}>
          {Math.round(testimonial.rating)}/5 from {testimonial.authorName}
          {testimonial.source === 'trustpilot' && ' on Trustpilot'}
        </span>
      </a>
    </li>
  )
}

export function renderOfferSummary(data: OfferSummaryData, ctx: SectionContext) {
  const s = data.items[0]
  if (s == null) return null

  // Only a visible testimonial section brings the review (refs.testimonial is loaded for it).
  const review = ctx.refs.testimonial
  const aside = (
    <div className="flex flex-col gap-3" data-testid="landing-sidebar">
      <div className={`${grain.blur} ${grain.iceland} rounded-[20px] px-6 py-5`}>
        <PriceLine s={s} />
      </div>
      <div className="b3d flex flex-col gap-4 rounded-[20px] p-5" style={{ background: CREAM }} data-testid="sidebar-cta-card">
        {ctx.cta != null && <FormLink href={ctx.cta.href}>{ctx.cta.label}</FormLink>}
        <ul className="f-body m-0 flex list-none flex-col gap-2.5 p-0 text-[14.5px] font-semibold" style={{ color: NAVY }} data-testid="sidebar-trust">
          {review != null && review.rating != null && <RatingItem testimonial={{ ...review, rating: review.rating }} />}
          {PRICE_BOX_POINTS.map(point => (
            <li key={point} className="inline-flex items-start gap-2" data-testid="price-box-point">
              <ShieldCheck aria-hidden size={17} strokeWidth={2} style={{ color: SALMON, flex: 'none', marginTop: 2 }} />
              {point}
            </li>
          ))}
        </ul>
      </div>
      {has(s.footnote) && <p className="f-body m-0 text-center text-[14px]" style={{ color: INK }}>{s.footnote}</p>}
    </div>
  )

  const mobile = ctx.cta != null ? (
    <div className="flex w-full items-center justify-between gap-3">
      <CompactPrice s={s} />
      <div className="flex-none" style={{ minWidth: 168 }}>
        <FormLink href={ctx.cta.href}>{ctx.cta.label}</FormLink>
      </div>
    </div>
  ) : null

  return { node: null, aside, mobile }
}
