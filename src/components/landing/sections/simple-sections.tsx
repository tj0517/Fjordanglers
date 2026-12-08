/**
 * The plain section types of pages built from sections (FA-7.04), each drawn with the component the
 * v2 offer page or the 3D style already has — the words come from the panel instead of the offer:
 *
 *   fact_grid      "At a glance"            → GlanceGrid (offer-at-a-glance.tsx)
 *   species_cards  "What you fish for"      → light 3D cards, the photo on top (STYLE §5)
 *   timeline       "The day"                → DayTimeline (day-timeline.tsx)
 *   checklist      "What to bring"          → BulletList on grain (offer-bring.tsx's look)
 *   included       "Included / Not included" → grain + BulletList / Box + ListRow (two looks)
 *   step_cards     "How booking works"      → CardGrid + StepCard (site/cards.tsx)
 *   price_list     "Price"                  → label / amount rows on grain
 *   faq            "Questions anglers ask"  → FaqList (site/faq.tsx)
 *   testimonial    "What anglers said"      → TestimonialBanner
 *
 * Each returns null when it has nothing to draw, so no heading is left over an empty block.
 */
import { CalendarDays, Clock, Fish, Gauge, MapPin, MessageCircle, Users, Waves, type LucideIcon } from 'lucide-react'
import { DayTimeline } from '@/components/experience-v2/day-timeline'
import { BulletList, ListRow } from '@/components/experience-v2/offer-box'
import { FaqList } from '@/components/site/faq'
import grain from '@/components/site/grain.module.css'
import { CREAM, MUTED, NAVY, ON_DARK, SALMON, Tag, PAGE_BG } from '@/components/site/ui'
import TestimonialBanner from '@/components/testimonial-banner'
import type {
  ChecklistData,
  FactGridData,
  FaqData,
  IncludedData,
  PriceListData,
  SpeciesCardsData,
  StepCardsData,
  TestimonialSectionData,
  TimelineData,
} from '@/lib/landing/section-types'
import type { FACT_ICONS } from '@/lib/landing/section-types'
import { SectionHead, galleryPhotos, has, moneyRangeText, moneyText, type SectionContext } from './shared'
import { GalleryCover } from '../gallery'
import { StepCardsGrid } from './step-cards-look'

const stack = 'flex flex-col gap-5'

const FACT_ICON: Record<(typeof FACT_ICONS)[number], LucideIcon> = {
  pin: MapPin, clock: Clock, group: Users, rod: Waves, language: MessageCircle, level: Gauge, calendar: CalendarDays, fish: Fish,
}

/**
 * "At a glance" (design pass 5, tj 2026-12-08): the cream 3D cards (`.b3d-cream`) — the page's own
 * background with the navy 3D edge — label over value, the panel's icon in orange. Empty values are
 * not drawn. (The v2 offer page keeps its tiles on grain, GlanceGrid.)
 */
export function renderFactGrid(data: FactGridData, ctx: SectionContext) {
  const cards = data.items.filter(f => has(f.value))
  if (cards.length === 0) return null
  return {
    node: (
      <div className={stack}>
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} dark={ctx.dark} />
        <ul className="m-0 grid list-none gap-3 p-0" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }} data-testid="fact-cards">
          {cards.map(f => {
            const Icon = f.icon != null ? FACT_ICON[f.icon] : null
            return (
              <li key={f.label} className="b3d-cream flex min-w-0 items-start gap-3" style={{ padding: '14px 16px', color: NAVY }}>
                {Icon != null && <Icon aria-hidden size={22} strokeWidth={2} className="mt-0.5 flex-none" style={{ color: SALMON }} />}
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="f-body block text-[11.5px] font-bold uppercase tracking-[0.1em]" style={{ color: MUTED }}>{f.label}</span>
                  <span className="f-body block whitespace-pre-line text-[15.5px] font-semibold leading-[1.35]">{f.value}</span>
                </span>
              </li>
            )
          })}
        </ul>
      </div>
    ),
  }
}

/**
 * "What you fish for" (design pass, tj 2026-12-08): the light 3D card stays, the fish photo leads —
 * large across the top of the card — then the name, the season tag and the line. Two to a row (2×2,
 * design pass 2), one on a phone. A species without a photo keeps its card, text only. Each species
 * has a photo list (design pass 4): the first is on the card, a click opens them all in the lightbox.
 */
export function renderSpeciesCards(data: SpeciesCardsData, ctx: SectionContext) {
  return {
    node: (
      <div className="flex flex-col gap-4">
        {has(data.heading) && (
          <h3 className="f-body m-0 text-[12.5px] font-bold uppercase tracking-[0.12em]" style={{ color: ctx.dark ? ON_DARK : MUTED }}>{data.heading}</h3>
        )}
        <ul className="m-0 grid list-none grid-cols-1 gap-5 p-0 sm:grid-cols-2" data-testid="species-cards">
          {data.items.map(sp => {
            const photos = galleryPhotos(ctx, sp.photos)
            return (
              <li key={sp.name} className="b3d flex flex-col overflow-hidden" style={{ background: CREAM, borderRadius: 16, color: NAVY }}>
                <GalleryCover photos={photos} name={sp.name} sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw" />
                <div className="flex min-w-0 flex-col gap-1.5" style={{ padding: '16px 18px 18px' }}>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="f-display m-0 text-[22px] font-bold leading-tight">{sp.name}</h4>
                    {has(sp.season) && <Tag tone="sand">{sp.season}</Tag>}
                  </div>
                  {has(sp.text) && <p className="f-body m-0 text-[14.5px]" style={{ lineHeight: 1.5, color: MUTED }}>{sp.text}</p>}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    ),
  }
}

export function renderTimeline(data: TimelineData, ctx: SectionContext) {
  const steps = data.items.map(s => ({ time: s.time ?? '', title: s.title, description: has(s.text) ? s.text : null }))
  return { node: <div className={stack}><SectionHead eyebrow={data.eyebrow} heading={data.heading} dark={ctx.dark} /><DayTimeline steps={steps} /></div> }
}

export function renderChecklist(data: ChecklistData, ctx: SectionContext) {
  return {
    node: (
      <div className={stack}>
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} dark={ctx.dark} />
        <div className={`${grain.blur} ${grain.iceland} rounded-[20px] px-6 py-6 sm:px-7`}>
          <BulletList items={data.items} mark="dark" className="grid gap-x-7 gap-y-3 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]" />
        </div>
      </div>
    ),
  }
}

export function renderIncluded(data: IncludedData, ctx: SectionContext) {
  const included = data.items.filter(i => i.kind === 'included').map(i => i.text)
  const excluded = data.items.filter(i => i.kind === 'not_included').map(i => i.text)
  return {
    node: (
      <div className={stack}>
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} dark={ctx.dark} />
        {/* Two cards in two looks (design pass, tj 2026-12-08 — the v2 offer page's pair as it was
            before FA-7.03): what you get on grain with light ticks, what you do not on a cream 3D card
            with crosses, so the two read apart at a glance. */}
        <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(280px,1fr))]">
          {included.length > 0 && (
            <div className={`${grain.blur} ${grain.fjord} flex flex-col gap-3 rounded-2xl px-6 py-[22px]`} data-testid="included-card">
              <h3 className="text-lg font-bold text-white">Included</h3>
              <BulletList items={included} mark="dark" />
            </div>
          )}
          {excluded.length > 0 && (
            <div className="b3d flex flex-col gap-3 rounded-2xl p-5" style={{ background: PAGE_BG }} data-testid="excluded-card">
              <h3 className="text-lg font-bold" style={{ color: NAVY }}>Not included</h3>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {excluded.map((text, i) => <ListRow key={`${i}-${text}`} mark="cross">{text}</ListRow>)}
              </ul>
            </div>
          )}
        </div>
      </div>
    ),
  }
}

export function renderStepCards(data: StepCardsData, ctx: SectionContext) {
  return {
    node: (
      <div className={stack}>
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} dark={ctx.dark} />
        {/* Design pass 5: ?hbw=cream shows the same cards as cream 3D cards, for comparing. */}
        <StepCardsGrid steps={data.items.map(s => ({ title: s.title, label: s.label, text: has(s.text) ? s.text : null }))} narrow={ctx.narrow} />
      </div>
    ),
  }
}

export function renderPriceList(data: PriceListData, ctx: SectionContext) {
  // A row without an amount is not drawn (D3: an unconfirmed price is an empty field).
  const rows = data.items.flatMap(row => {
    if (row.amount_cents == null) return []
    const amount = row.amount_to_cents != null && row.amount_to_cents > row.amount_cents
      ? moneyRangeText(row.amount_cents, row.amount_to_cents, row.currency)
      : moneyText(row.amount_cents, row.currency)
    return [{ label: row.label, amount: row.from_prefix ? `from ${amount}` : amount }]
  })
  if (rows.length === 0 && !has(data.heading) && !has(data.subtitle)) return null
  return {
    node: (
      <div className={stack}>
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
        {rows.length > 0 && (
          <dl className={`${grain.blur} ${grain.iceland} m-0 flex flex-col rounded-[20px] px-6 py-2 sm:px-8`} data-testid="price-list">
            {rows.map((row, i) => (
              <div
                key={`${i}-${row.label}`}
                className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4"
                style={i < rows.length - 1 ? { borderBottom: '1px solid rgba(255,255,255,.22)' } : undefined}
              >
                <dt className="f-body text-[15.5px]" style={{ color: ON_DARK }}>{row.label}</dt>
                <dd className="f-display m-0 text-[20px] font-bold text-white">{row.amount}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    ),
  }
}

export function renderFaq(data: FaqData, ctx: SectionContext) {
  return {
    node: (
      <div className="flex flex-wrap items-start gap-x-12 gap-y-7">
        <div className="flex-[1_1_260px]"><SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} /></div>
        <FaqList entries={data.items.map(q => ({ question: q.question, answer: q.answer }))} />
      </div>
    ),
  }
}

/** No active testimonial → nothing, not even the heading (tj, 2026-12-06). */
export function renderTestimonial(data: TestimonialSectionData, ctx: SectionContext) {
  if (ctx.refs.testimonial == null) return null
  return { node: <TestimonialBanner testimonial={ctx.refs.testimonial} eyebrow={data.eyebrow} heading={data.heading} /> }
}
