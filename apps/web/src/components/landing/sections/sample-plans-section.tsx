/**
 * `sample_plans` (FA-7.08) — "Trips from this season": guides' example plans in a slider with
 * filters (plan-slider.tsx). PAGES.md rule 1: every plan is a guide's offer — a plan is drawn only
 * when its guide resolves (active, not hidden; first name only, rule 3); a plan with no guide set
 * (the migration leaves them empty, P4) or a hidden one is not drawn. No plan left → the public page
 * draws nothing and the admin preview draws a warning (the D2 pattern of `inquiry_form`).
 *
 * "A plan like this" goes to the "Plan your trip" form with the plan picked: the plan's offer when
 * it points at an active one, otherwise an inquiry without an offer naming the plan.
 */
import type { SamplePlansData } from '@fa/db/shared/landing/section-types'
import { shownFilters, type SliderPlan } from '@/lib/landing/sample-plans'
import { PlanSlider, type PlanSliderLabels } from './plan-slider'
import { PLAN_FORM_ANCHOR } from './plan-form-section'
import { SectionHead, has, moneyText, photoUrl, type SectionContext } from './shared'

function text(value: string | null | undefined): string | null {
  return has(value) ? value.trim() : null
}

/** The plans the slider draws, in the panel's order. */
function sliderPlans(data: SamplePlansData, ctx: SectionContext): SliderPlan[] {
  const content = data.items[0]
  if (content == null) return []
  const tagOf = new Map(content.filters.map(f => [f.kind, f.tag]))
  const daysUnit = text(content.days_label)
  const nightsUnit = text(content.nights_label)
  const prefix = text(content.price_prefix)

  return content.plans.flatMap((plan, i) => {
    if (!plan.visible || plan.guide_id == null) return []
    const guide = ctx.refs.guides[plan.guide_id.toLowerCase()]
    if (guide == null) return []
    const offer = plan.offer_id != null ? ctx.refs.offers[plan.offer_id.toLowerCase()] : undefined
    const url = photoUrl(ctx, plan.photo)

    const chips: string[] = []
    if (plan.days != null) chips.push(daysUnit != null ? `${plan.days} ${daysUnit}` : String(plan.days))
    if (plan.nights != null) chips.push(nightsUnit != null ? `${plan.nights} ${nightsUnit}` : String(plan.nights))
    else if (has(plan.base_label)) chips.push(plan.base_label.trim())

    return [{
      key: `${i}-${plan.title}`,
      kind: plan.kind,
      tag: tagOf.get(plan.kind) ?? null,
      title: plan.title,
      photo: url != null && plan.photo != null ? { url, alt: plan.photo.alt, focus: plan.photo.focus } : null,
      guideFirstName: guide.firstName,
      guidePhoto: guide.photo,
      chips,
      lines: plan.lines,
      price: plan.price_from_cents != null ? `${prefix != null ? `${prefix} ` : ''}${moneyText(plan.price_from_cents, plan.currency)}` : null,
      offerId: offer?.id ?? null,
      pdfUrl: plan.offer_pdf != null ? photoUrl(ctx, { path: plan.offer_pdf }) : null,
    }]
  })
}

export function renderSamplePlans(data: SamplePlansData, ctx: SectionContext) {
  const content = data.items[0]
  const plans = sliderPlans(data, ctx)
  if (content == null || plans.length === 0) {
    if (!ctx.preview) return null
    return {
      node: (
        <div className="flex flex-col gap-4">
          <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
          <p role="note" data-testid="sample-plans-warning" className="f-body m-0 rounded-xl bg-[#FDFAF7] px-5 py-4 text-[15px] font-semibold text-[#0A2E4D]">
            No plan has an active guide set: the slider is hidden on the public page. Set a guide on at least one shown plan.
          </p>
        </div>
      ),
    }
  }

  const labels: PlanSliderLabels = {
    plannedBy: text(content.planned_by_label),
    planHeading: text(content.plan_heading),
    counter: text(content.counter_label),
    priceNote: text(content.price_note),
    planCta: text(content.plan_cta_label),
    ownTrip: has(content.own_trip_label) && content.own_trip_href != null ? { label: content.own_trip_label.trim(), href: content.own_trip_href } : null,
  }

  return {
    node: (
      <div className="flex flex-col gap-7">
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
        <PlanSlider
          plans={plans}
          filters={shownFilters(content.all_label, content.filters, plans)}
          labels={labels}
          formHref={`#${PLAN_FORM_ANCHOR}`}
        />
      </div>
    ),
  }
}
