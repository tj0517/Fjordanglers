/**
 * Section type registry (FA-7.01): `landing_sections.type` → the zod schema of its content + what
 * draws it. The database does not close the list of types; this file and
 * packages/db/src/shared/landing/section-types.ts do — the schemas live there (client-safe, FA-7.02), so the admin
 * panel validates saves and generates its forms from the very schema this file renders with.
 *
 * A section the registry cannot render — a type it does not know, or content that fails the type's
 * schema — is skipped and logged; the rest of the page renders. One bad row in the panel must never
 * take a live page down. A section with nothing to draw (no guide resolves, no testimonial, a block
 * with nothing to show) is skipped without a log: an empty field is never drawn, a heading included.
 *
 * FA-7.04: a type renders with a context — what the sections point at (refs), whether it sits in the
 * column next to the sidebar (`offer_summary` starts that column; the `flow` types after it fill it
 * until the first `full` one), whether its background is grain. `offer_summary` also draws the
 * sidebar and the phone's bottom bar.
 *
 * Adding a type: write its schema in section-types.ts and its renderer, add one `defineSection` line.
 */
import type { ReactNode } from 'react'
import type { z } from 'zod'
import type { LandingBackground, LandingRefs, LandingSection } from '@fa/db/shared/landing/page'
import {
  blogCardsSchema,
  checklistSchema,
  ctaBandSchema,
  factGridSchema,
  faqSchema,
  guidePortraitsSchema,
  iconCardsSchema,
  includedSchema,
  inquiryFormSchema,
  offerSummarySchema,
  photoSplitSchema,
  planFormSchema,
  priceListSchema,
  richTextSchema,
  salmonWeeksSchema,
  samplePlansSchema,
  sectionWidth,
  speciesCardsSchema,
  stepCardsSchema,
  suggestionSchema,
  testimonialSchema,
  timelineSchema,
  tripCardsSchema,
  whereWhenSchema,
} from '@fa/db/shared/landing/section-types'
import { RichTextSection } from './sections/rich-text-section'
import { renderOfferSummary } from './sections/offer-summary-section'
import { renderTripCards } from './sections/trip-cards-section'
import { renderGuidePortraits } from './sections/guide-portraits-section'
import { renderWhereWhen } from './sections/where-when-section'
import { inquiryChoices, noOfferWizard, renderInquiryForm } from './sections/inquiry-form-section'
import { renderSalmonWeeks } from './sections/salmon-weeks-section'
import { renderIconCards } from './sections/icon-cards-section'
import { renderSamplePlans } from './sections/sample-plans-section'
import { renderPhotoSplit } from './sections/photo-split-section'
import { PLAN_FORM_ANCHOR, renderPlanForm } from './sections/plan-form-section'
import { renderSuggestion } from './sections/suggestion-section'
import { SUGGESTION_ANCHOR } from './sections/suggestion-form'
import { renderCtaBand } from './sections/cta-band-section'
import { renderBlogCards } from './sections/blog-cards-section'
import { renderOfferPrices } from './sections/offer-prices-section'
import { offerPricesRenderSchema } from '@fa/db/shared/landing/types/experience'
import {
  renderChecklist,
  renderFactGrid,
  renderFaq,
  renderIncluded,
  renderPriceList,
  renderSpeciesCards,
  renderStepCards,
  renderTestimonial,
  renderTimeline,
} from './sections/simple-sections'
import { INQUIRY_ANCHOR, REVIEWS_ANCHOR, moneyText, type SectionContext } from './sections/shared'
import type { PageInquiryForm } from './sections/offer-choice'
import { formTexts } from '@fa/db/shared/forms/form-texts'
import { hubArticlesSchema, hubDestinationsSchema, hubGuidesSchema, hubOffersSchema, hubPlanSchema, hubReviewsSchema, hubSeasonSchema } from '@fa/db/shared/landing/types/hub'
import { renderHubArticles, renderHubDestinations, renderHubGuides, renderHubOffers, renderHubPlan, renderHubReviews, renderHubSeason } from '@/components/destination-hub/hub-sections'

/**
 * `node` goes in the section's frame (its background: cream, grain, the orange band). `below` is drawn
 * right under the frame, outside it (design pass 2: "Your guides" keeps its water map on the page
 * background when the section is grain). A section never draws a grain box of its own — the grain is
 * the section's background, picked in the panel.
 */
type Drawn = { node: ReactNode; below?: ReactNode; aside?: ReactNode; mobile?: ReactNode }
type Prepared = { ok: true; drawn: Drawn | null } | { ok: false; reason: string }

type SectionEntry = {
  prepare: (section: LandingSection, ctx: SectionContext) => Prepared
  /** `none`: the section draws its own block (the testimonial band); the page adds no frame. */
  frame: 'section' | 'none'
  /** The section's anchor on the page. */
  anchor?: string
  /** Continues the section above it: no separator line (species cards under "About this trip"). */
  continues?: boolean
}

/** What a schema sees: the section's content fields. Common fields (id, background…) are the wrapper's. */
function contentOf(section: LandingSection) {
  return {
    eyebrow: section.eyebrow,
    heading: section.heading,
    subtitle: section.subtitle,
    body: section.body,
    photos: section.photos,
    items: section.items,
    form_texts: section.formTexts ?? {},
  }
}

function parse<S extends z.ZodType>(schema: S, section: LandingSection): { ok: true; data: z.output<S> } | { ok: false; reason: string } {
  const parsed = schema.safeParse(contentOf(section))
  if (parsed.success) return { ok: true, data: parsed.data }
  return { ok: false, reason: parsed.error.issues.map(i => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ') }
}

function defineSection<S extends z.ZodType>(
  schema: S,
  render: (data: z.output<S>, ctx: SectionContext) => Drawn | null,
  options: Omit<SectionEntry, 'prepare' | 'frame'> & { frame?: SectionEntry['frame'] } = {},
): SectionEntry {
  return {
    frame: options.frame ?? 'section',
    anchor: options.anchor,
    continues: options.continues,
    prepare: (section, ctx) => {
      const parsed = parse(schema, section)
      return parsed.ok ? { ok: true, drawn: render(parsed.data, ctx) } : parsed
    },
  }
}

// A Map, not an object literal: a type such as "constructor" must not resolve to Object.prototype.
const SECTION_REGISTRY: ReadonlyMap<string, SectionEntry> = new Map([
  ['rich_text', defineSection(richTextSchema, (data, ctx) => ({ node: <RichTextSection data={data} ctx={ctx} /> }))],
  ['offer_summary', defineSection(offerSummarySchema, renderOfferSummary)],
  ['trip_cards', defineSection(tripCardsSchema, renderTripCards)],
  ['fact_grid', defineSection(factGridSchema, renderFactGrid)],
  ['species_cards', defineSection(speciesCardsSchema, renderSpeciesCards, { continues: true })],
  ['guide_portraits', defineSection(guidePortraitsSchema, renderGuidePortraits, { anchor: 'guides' })],
  ['timeline', defineSection(timelineSchema, renderTimeline)],
  ['checklist', defineSection(checklistSchema, renderChecklist)],
  ['included', defineSection(includedSchema, renderIncluded)],
  ['step_cards', defineSection(stepCardsSchema, renderStepCards, { anchor: 'booking' })],
  ['price_list', defineSection(priceListSchema, renderPriceList, { anchor: 'price' })],
  ['testimonial', defineSection(testimonialSchema, renderTestimonial, { frame: 'none', anchor: REVIEWS_ANCHOR })],
  ['where_when', defineSection(whereWhenSchema, renderWhereWhen)],
  ['faq', defineSection(faqSchema, renderFaq, { anchor: 'faq' })],
  ['inquiry_form', defineSection(inquiryFormSchema, renderInquiryForm, { anchor: INQUIRY_ANCHOR })],
  ['salmon_weeks', defineSection(salmonWeeksSchema, renderSalmonWeeks, { anchor: 'season' })],
  // FA-7.08
  ['icon_cards', defineSection(iconCardsSchema, renderIconCards)],
  ['sample_plans', defineSection(samplePlansSchema, renderSamplePlans, { anchor: 'plans' })],
  ['photo_split', defineSection(photoSplitSchema, renderPhotoSplit, { anchor: 'stay' })],
  ['plan_form', defineSection(planFormSchema, renderPlanForm, { anchor: PLAN_FORM_ANCHOR })],
  // FA-7.07
  ['suggestion', defineSection(suggestionSchema, renderSuggestion, { anchor: SUGGESTION_ANCHOR })],
  ['cta_band', defineSection(ctaBandSchema, renderCtaBand)],
  ['blog_cards', defineSection(blogCardsSchema, renderBlogCards, { anchor: 'journal' })],
  // FA-7.14 (lane C): the country hub's blocks — they draw their own frame and anchors.
  ['hub_offers', defineSection(hubOffersSchema, renderHubOffers, { frame: 'none' })],
  ['hub_season', defineSection(hubSeasonSchema, renderHubSeason, { frame: 'none' })],
  ['hub_guides', defineSection(hubGuidesSchema, renderHubGuides, { frame: 'none' })],
  ['hub_reviews', defineSection(hubReviewsSchema, renderHubReviews, { frame: 'none' })],
  ['hub_articles', defineSection(hubArticlesSchema, renderHubArticles, { frame: 'none' })],
  ['hub_destinations', defineSection(hubDestinationsSchema, renderHubDestinations, { frame: 'none' })],
  ['hub_plan', defineSection(hubPlanSchema, renderHubPlan, { frame: 'none' })],
  // FA-7.13 (lane B): the offer's price table; its rows are put in by the data layer at render.
  ['offer_prices', defineSection(offerPricesRenderSchema, renderOfferPrices, { anchor: 'price' })],
])

export type ResolvedSection = {
  id: string
  type: string
  background: LandingBackground
  visible: boolean
  node: ReactNode
  /** Drawn under the frame, outside it (see `Drawn`). */
  below: ReactNode
  frame: SectionEntry['frame']
  anchor?: string
  continues: boolean
}

export type ResolvedPage = {
  /** Sections before the summary (full width). */
  before: ResolvedSection[]
  /** The summary's sidebar and bottom bar, when the page has one that draws. */
  summary: { section: ResolvedSection; aside: ReactNode; mobile: ReactNode } | null
  /** The `flow` sections right after the summary: the column next to the sidebar. */
  column: ResolvedSection[]
  /** Everything after the column (full width). */
  after: ResolvedSection[]
}

type PageContext = Omit<SectionContext, 'narrow' | 'dark'>

/**
 * The sections the page can draw, in order and in their places. Each skipped one is logged with
 * the page it belongs to, its id, type and the reason — the log is how a broken row in the panel
 * gets found.
 */
export function resolveSections(sections: LandingSection[], pageLabel: string, pageCtx: PageContext): ResolvedPage {
  const out: ResolvedPage = { before: [], summary: null, column: [], after: [] }
  let place: 'before' | 'column' | 'after' = 'before'

  for (const section of sections) {
    const entry = SECTION_REGISTRY.get(section.type)
    if (entry == null) {
      console.error(`[landing] ${pageLabel}: section ${section.id} skipped — unknown type "${section.type}"`)
      continue
    }
    const isSummary = section.type === 'offer_summary' && out.summary == null && place === 'before'
    // The column runs while the sections are `flow`; the first `full` one ends it for good.
    if (place === 'column' && sectionWidth(section.type) !== 'flow') place = 'after'

    // Narrow = the column next to the sidebar, decided by the page's layout, never by the section:
    // a page without a sidebar (multi-day, trips) draws every section at the page's full width with
    // its full grids (design pass 2, tj 2026-12-09 — pass 11's column width on such pages undone).
    const ctx: SectionContext = { ...pageCtx, narrow: place === 'column', dark: section.background === 'grain' }
    const prepared = entry.prepare(section, ctx)
    if (!prepared.ok) {
      console.error(`[landing] ${pageLabel}: section ${section.id} (${section.type}) skipped — ${prepared.reason}`)
      continue
    }
    const drawn = prepared.drawn
    if (drawn == null) continue

    const resolved: ResolvedSection = {
      id: section.id,
      type: section.type,
      background: section.background,
      visible: section.visible,
      node: drawn.node,
      below: drawn.below ?? null,
      frame: entry.frame,
      anchor: entry.anchor,
      continues: entry.continues === true,
    }
    if (isSummary) {
      out.summary = { section: resolved, aside: drawn.aside ?? null, mobile: drawn.mobile ?? null }
      place = 'column'
      continue
    }
    out[place].push(resolved)
  }
  return out
}

/**
 * The page's first visible inquiry form that parses — what the page-wide option choice holds, so a
 * trip card above the form can pick for it (D1): its options, and what the form runs on with none
 * (the page's H1 as the trip, no offer). Null when the page has no visible inquiry form.
 */
export function pageInquiryForm(sections: LandingSection[], refs: LandingRefs, pageSlug: string, title: string): PageInquiryForm | null {
  for (const section of sections) {
    if (section.type !== 'inquiry_form' || !section.visible) continue
    const parsed = parse(inquiryFormSchema, section)
    if (!parsed.ok) continue
    // Batch 10: every choice asks the Details questions with the page's species and this form's texts.
    const details = { species: refs.species ?? [], texts: formTexts(parsed.data.form_texts) }
    return {
      choices: inquiryChoices(parsed.data, refs, pageSlug).map(c => ({ ...c, wizard: { ...c.wizard, ...details } })),
      base: { ...noOfferWizard(pageSlug, title, null), ...details },
    }
  }
  return null
}

/**
 * The page's "from" price for the pinned CTA bar (design pass 9): the price section's main card
 * ("What a trip costs", a row marked "main" with an amount), else the lowest price of the shown
 * sample plans in one currency, with the plans' own prefix ("from"). Null when the page has neither.
 */
export function pageFromPrice(sections: LandingSection[], refs: LandingRefs): string | null {
  for (const section of sections) {
    if (!section.visible || section.type !== 'price_list') continue
    const parsed = parse(priceListSchema, section)
    const main = parsed.ok ? parsed.data.items.find(r => r.card === 'main' && r.amount_cents != null) : undefined
    if (main?.amount_cents != null) return `${main.from_prefix ? 'from ' : ''}${moneyText(main.amount_cents, main.currency)}`
  }
  for (const section of sections) {
    if (!section.visible || section.type !== 'sample_plans') continue
    const parsed = parse(samplePlansSchema, section)
    const content = parsed.ok ? parsed.data.items[0] : undefined
    if (content == null) continue
    const shown = content.plans.filter(p => p.visible && p.guide_id != null && refs.guides[p.guide_id.toLowerCase()] != null && p.price_from_cents != null)
    // Amounts in different currencies are not compared: the lowest among the first priced plan's currency.
    const priced = shown.filter(p => p.currency === shown[0]?.currency)
    const lowest = priced.reduce<(typeof priced)[number] | null>((low, p) => low == null || (p.price_from_cents ?? 0) < (low.price_from_cents ?? 0) ? p : low, null)
    if (lowest?.price_from_cents != null) {
      const prefix = content.price_prefix?.trim()
      return `${prefix != null && prefix !== '' ? `${prefix} ` : ''}${moneyText(lowest.price_from_cents, lowest.currency)}`
    }
  }
  return null
}
