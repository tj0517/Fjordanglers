/**
 * `plan_form` (FA-7.08) — "Plan your trip": the heading block and the short form (./plan-form.tsx)
 * on the section's background (grain in the mockup). The form always draws — it needs no offer —
 * and its note (who the trip agreement is with) is the panel's text.
 *
 * The anchor is the mockup's `#ask`: the hero buttons, "A plan like this" and "Or build your own
 * trip" point at it.
 */
import { getHubCountries, getHubForSlug } from '@/lib/destinations'
import type { PlanFormData } from '@/lib/landing/section-types'
import { PlanForm } from './plan-form'
import { SectionHead, has, type SectionContext } from './shared'

export const PLAN_FORM_ANCHOR = 'ask'

/** The page hub's one country (for the lead value estimate), or null for a hub of several. */
function hubCountry(pageSlug: string): string | null {
  const hub = getHubForSlug(pageSlug.split('/')[0] ?? '')
  const countries = hub == null ? [] : getHubCountries(hub)
  return countries.length === 1 ? countries[0]! : null
}

export function renderPlanForm(data: PlanFormData, ctx: SectionContext) {
  return {
    node: (
      <div className="flex flex-col gap-7">
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
        <PlanForm pageSlug={ctx.pageSlug} country={hubCountry(ctx.pageSlug)} note={has(data.body) ? data.body : null} />
      </div>
    ),
  }
}
