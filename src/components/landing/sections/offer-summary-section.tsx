/**
 * `offer_summary` (FA-7.04) — what sits under the hero of an offer-like page (the v2 offer template,
 * PAGES.md "Szablon islandzki"): a trust strip in the page column, and the sidebar with the "from"
 * price and the page's CTA, which runs next to the sections after it. On a phone the sidebar is the
 * bottom bar of the v2 offer page (`OfferMobileBar`).
 *
 * The trust strip (design pass, tj 2026-12-08) is the home hero's: at most three short items in one
 * line — the stars of the review the page shows (its `testimonial` section; none → no stars) and the
 * panel's "Promises" lines. The "Facts" chips are no longer drawn: "At a glance" is the one place
 * with the trip's facts.
 *
 * Under the price and the CTA (design pass 2, tj 2026-12-08): the same review, small — stars, one or
 * two lines of the quote, the angler's first name and country. Same source as the "What anglers said"
 * section (the page's testimonial, loaded only when that section is on the page); no review → nothing.
 *
 * No availability, no calculator (PAGES.md rule 2): a price "from", set in the panel, and a button
 * that opens the inquiry form.
 */
import { ShieldCheck } from 'lucide-react'
import grain from '@/components/site/grain.module.css'
import { CREAM, INK, LINE, MUTED, NAVY, ON_DARK, SALMON, SALMON_ON_DARK } from '@/components/site/ui'
import type { Testimonial } from '@/lib/supabase/testimonials'
import { anglerCountryName } from '@/lib/angler-countries'
import type { OfferSummaryData } from '@/lib/landing/section-types'
import { FormLink } from './offer-choice'
import { has, moneyText, type SectionContext } from './shared'

type Summary = OfferSummaryData['items'][number]

function PriceLine({ s }: { s: Summary }) {
  if (s.price_from_cents == null) return null
  return (
    <span className="f-display font-bold" style={{ fontSize: 30, lineHeight: 1.1, color: '#FFFFFF' }}>
      from {moneyText(s.price_from_cents, s.currency)}
      {has(s.price_unit) && <span className="f-body text-[15px] font-semibold" style={{ color: ON_DARK }}> {s.price_unit}</span>}
    </span>
  )
}

/** The phone's bottom bar: the price and its unit on two lines, no label — the button needs the width. */
function CompactPrice({ s }: { s: Summary }) {
  if (s.price_from_cents == null) return null
  return (
    <span className="flex min-w-0 flex-col">
      <span className="f-display truncate text-[20px] font-bold leading-tight" style={{ color: NAVY }}>from {moneyText(s.price_from_cents, s.currency)}</span>
      {has(s.price_unit) && <span className="f-body truncate text-[13.5px] font-semibold" style={{ color: MUTED }}>{s.price_unit}</span>}
    </span>
  )
}

/** The trust strip holds at most this many items (tj 2026-12-08). */
const TRUST_MAX = 3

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
      <Stars rating={testimonial.rating} />
      <span>
        {Math.round(testimonial.rating)}/5 from {testimonial.authorName}
        {testimonial.source === 'trustpilot' && ' on Trustpilot'}
      </span>
    </li>
  )
}

/** The page's review, small, under the sidebar's CTA. */
function SidebarReview({ testimonial }: { testimonial: Testimonial }) {
  const from = anglerCountryName(testimonial.authorCountry)
  return (
    <figure className="m-0 flex flex-col gap-2 px-1 pt-2" style={{ borderTop: `1px solid ${LINE}` }} data-testid="sidebar-review">
      <span className="flex items-center justify-between gap-3">
        <span className="f-body text-[12px] font-bold uppercase tracking-[0.12em]" style={{ color: MUTED }}>Angler review</span>
        {testimonial.rating != null && <Stars rating={testimonial.rating} />}
      </span>
      <blockquote className="f-body m-0 line-clamp-2 text-[14.5px] italic" style={{ color: INK, lineHeight: 1.5 }}>
        “{testimonial.quote}”
      </blockquote>
      <figcaption className="f-body text-[13.5px] font-semibold" style={{ color: NAVY }}>
        {testimonial.authorName}{from != null && <span style={{ color: MUTED, fontWeight: 400 }}> · {from}</span>}
      </figcaption>
    </figure>
  )
}

function trustStrip({ testimonial, promises }: { testimonial: Testimonial | null; promises: readonly string[] }) {
  const rated = testimonial != null && testimonial.rating != null ? { ...testimonial, rating: testimonial.rating } : null
  const lines = promises.filter(has).slice(0, TRUST_MAX - (rated != null ? 1 : 0))
  if (rated == null && lines.length === 0) return null
  return (
    <ul className="f-body m-0 flex list-none flex-wrap items-center gap-x-6 gap-y-3 p-0 text-[14.5px] font-semibold" style={{ color: NAVY }} data-testid="trust-strip">
      {rated != null && <RatingItem testimonial={rated} />}
      {lines.map(line => (
        <li key={line} className="inline-flex items-center gap-2">
          <ShieldCheck aria-hidden size={17} strokeWidth={2} style={{ color: SALMON, flex: 'none' }} />
          {line}
        </li>
      ))}
    </ul>
  )
}

export function renderOfferSummary(data: OfferSummaryData, ctx: SectionContext) {
  const s = data.items[0]
  if (s == null) return null

  // Only a visible testimonial section brings the review (refs.testimonial is loaded for it).
  const node = trustStrip({ testimonial: ctx.refs.testimonial, promises: s.promises })

  const hasPrice = s.price_from_cents != null
  const aside = (hasPrice || ctx.cta != null || has(s.footnote)) ? (
    <div className="flex flex-col gap-3" data-testid="landing-sidebar">
      {hasPrice && (
        <div className={`${grain.blur} ${grain.iceland} flex flex-col gap-1.5 rounded-[20px] px-6 py-5`}>
          {has(s.price_label) && <span className="f-body text-[12.5px] font-bold uppercase tracking-[0.12em]" style={{ color: SALMON_ON_DARK }}>{s.price_label}</span>}
          <PriceLine s={s} />
        </div>
      )}
      {(ctx.cta != null || has(s.cta_note)) && (
        <div className="flex flex-col gap-3 rounded-[20px] p-5" style={{ background: CREAM, border: `1px solid ${LINE}` }}>
          {ctx.cta != null && <FormLink href={ctx.cta.href}>{ctx.cta.label}</FormLink>}
          {has(s.cta_note) && <p className="f-body m-0 text-center text-[14px]" style={{ color: MUTED }}>{s.cta_note}</p>}
        </div>
      )}
      {has(s.footnote) && <p className="f-body m-0 text-center text-[14px]" style={{ color: INK }}>{s.footnote}</p>}
      {ctx.refs.testimonial != null && <SidebarReview testimonial={ctx.refs.testimonial} />}
    </div>
  ) : null

  const mobile = ctx.cta != null ? (
    <div className="flex w-full items-center justify-between gap-3">
      <CompactPrice s={s} />
      <div className="flex-none" style={{ minWidth: 168 }}>
        <FormLink href={ctx.cta.href}>{ctx.cta.label}</FormLink>
      </div>
    </div>
  ) : null

  if (node == null && aside == null) return null
  return { node, aside, mobile }
}
