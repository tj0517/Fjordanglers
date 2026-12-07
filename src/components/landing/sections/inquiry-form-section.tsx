/**
 * `inquiry_form` (FA-7.04) — "Send your inquiry": the heading block and the offer choice over the v2
 * inquiry form (./offer-choice.tsx). The choices are the section's items whose offer resolves —
 * active, read by the data layer; an item with no offer set, or with one that is no longer active,
 * is not offered.
 *
 * No choice left (prod starts this way: the offers are set in the panel, P4) → the public page
 * draws no form section at all, and the admin preview draws a warning in its place (D2).
 */
import type { InquiryFormData } from '@/lib/landing/section-types'
import type { LandingRefs } from '@/lib/landing/page'
import { OfferChoiceForm, type OfferChoice } from './offer-choice'
import { SectionHead, type SectionContext } from './shared'

/** The form's choices, in the panel's order: items whose offer resolved. */
export function inquiryChoices(data: InquiryFormData, refs: LandingRefs, pageSlug: string): OfferChoice[] {
  return data.items.flatMap(item => {
    const offer = item.offer_id != null ? refs.offers[item.offer_id.toLowerCase()] : undefined
    if (offer == null) return []
    return [{
      offerId: offer.id,
      label: item.label,
      guideFirstName: offer.guideFirstName,
      wizard: {
        experiencePageId:   offer.id,
        // The choice's label, not the offer's title: the title can carry a guide's surname, and
        // this goes to the browser (trip_name of the Ads conversion).
        experienceName:     item.label,
        country:            offer.country,
        responseSlaHours:   offer.responseSlaHours,
        licenseUrl:         null,
        offerMode:          offer.offerMode,
        currency:           offer.currency,
        // A `fixed` offer's "from" total needs its price table, which this page does not load:
        // no total, so the form asks no budget question for it (asksBudget).
        fromTotalCents:     null,
        priceFromCents:     offer.priceFromCents,
        priceToCents:       offer.priceToCents,
        minDays:            offer.minDays,
        maxDays:            offer.maxDays,
        maxAnglersPerGuide: offer.maxAnglersPerGuide,
        pageSlug,
      },
    }]
  })
}

export function renderInquiryForm(data: InquiryFormData, ctx: SectionContext) {
  const choices = inquiryChoices(data, ctx.refs, ctx.pageSlug)
  if (choices.length === 0) {
    if (!ctx.preview) return null
    return {
      node: (
        <div className="flex flex-col gap-4">
          <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
          <p role="note" data-testid="inquiry-form-warning" className="f-body m-0 rounded-xl bg-[#FDFAF7] px-5 py-4 text-[15px] font-semibold text-[#0A2E4D]">
            No offers set: the form is hidden on the public page. Set at least one active offer under “Offers to choose from”.
          </p>
        </div>
      ),
    }
  }
  return {
    node: (
      <div className="flex flex-wrap items-start gap-x-12 gap-y-7">
        <div className="flex-[1_1_260px]">
          <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
        </div>
        <OfferChoiceForm />
      </div>
    ),
  }
}
