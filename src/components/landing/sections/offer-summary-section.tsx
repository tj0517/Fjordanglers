/**
 * `offer_summary` (FA-7.04) — what sits under the hero of an offer-like page (the v2 offer template,
 * PAGES.md "Szablon islandzki"): the chips and the ticked lines in the page column, and the sidebar
 * with the "from" price and the page's CTA, which runs next to the sections after it. On a phone
 * the sidebar is the bottom bar of the v2 offer page (`OfferMobileBar`).
 *
 * No availability, no calculator (PAGES.md rule 2): a price "from", set in the panel, and a button
 * that goes to the inquiry form.
 */
import { ListRow } from '@/components/experience-v2/offer-box'
import grain from '@/components/site/grain.module.css'
import { CREAM, INK, LINE, MUTED, NAVY, ON_DARK, SALMON_ON_DARK } from '@/components/site/ui'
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

export function renderOfferSummary(data: OfferSummaryData, ctx: SectionContext) {
  const s = data.items[0]
  if (s == null) return null

  const node = (s.facts.length > 0 || s.promises.length > 0) ? (
    <div className="flex flex-col gap-5">
      {s.facts.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Trip facts">
          {s.facts.map(fact => (
            <li key={fact} className="f-body rounded-full text-[14.5px] font-semibold" style={{ background: CREAM, border: `1px solid ${LINE}`, color: NAVY, padding: '7px 14px' }}>{fact}</li>
          ))}
        </ul>
      )}
      {s.promises.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {s.promises.map(line => <ListRow key={line} mark="light">{line}</ListRow>)}
        </ul>
      )}
    </div>
  ) : null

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
