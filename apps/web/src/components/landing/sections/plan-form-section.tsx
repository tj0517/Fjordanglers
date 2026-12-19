/**
 * `plan_form` (FA-7.08) — "Plan your trip": the heading block and the short form (./plan-form.tsx)
 * on the section's background (grain in the mockup). The form always draws — it needs no offer —
 * and its note (who the trip agreement is with) is the panel's text.
 *
 * The anchor is the mockup's `#ask`: the hero buttons, "A plan like this" and "Or build your own
 * trip" point at it.
 */
import type { PlanFormData } from '@fa/db/shared/landing/section-types'
import { PlanForm } from './plan-form'
import { formTexts } from '@fa/db/shared/forms/form-texts'
import { SectionHead, has, hubCountry, type SectionContext } from './shared'

export const PLAN_FORM_ANCHOR = 'ask'

export function renderPlanForm(data: PlanFormData, ctx: SectionContext) {
  return {
    node: (
      <div className="flex flex-col gap-7">
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
        <PlanForm
          pageSlug={ctx.pageSlug}
          country={hubCountry(ctx.pageSlug)}
          note={has(data.body) ? data.body : null}
          species={ctx.refs.species ?? []}
          texts={formTexts(data.form_texts)}
        />
      </div>
    ),
  }
}
