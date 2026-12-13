/**
 * `inquiry_form` (FA-7.04) — "Send your inquiry": the heading block and the option choice over the v2
 * inquiry form (./offer-choice.tsx).
 *
 * Design pass 2 (tj 2026-12-09): the form takes an inquiry with no offer (NO_OFFER_FORM_TYPES). Its
 * options ("Classic", "Big fish"…) are the panel's labels; every option is offered, and the inquiry
 * records the one picked (`selected_option`) with the page's slug and attribution. An option whose
 * offer is set and active pins the inquiry to that offer at once; one with no offer (or an offer no
 * longer active) files it with no offer — FA assigns one by hand in /admin/inquiries. The form draws
 * whenever the section is on, with or without options.
 *
 * Days (tj 2026-12-09): the form's own rule, not the offer's `min_days` — one day, or several
 * separate days picked on the calendar; a flexible month takes any number of days from 1
 * (LANDING_MIN_DAYS). The form names itself (`form_type`) so the API applies the same rule.
 */
import type { InquiryFormData } from '@/lib/landing/section-types'
import { LANDING_MIN_DAYS } from '@/lib/landing/form-rules'
import type { LandingRefs } from '@/lib/landing/page'
import type { InquiryWizardPage } from '@/components/inquiry-wizard/inquiry-wizard'
import { OfferChoiceForm, OfferChoiceSummary, type OfferChoice } from './offer-choice'
import { SectionHead, hubCountry, type SectionContext } from './shared'

/**
 * What the form runs on when the inquiry has no offer: the rules a new offer starts with (the
 * `experience_pages` column defaults — custom pricing, no price range so no budget question, from 1
 * day, 2 anglers per guide, a 24 h answer). The country is the page hub's.
 */
export function noOfferWizard(pageSlug: string, name: string, option: string | null): InquiryWizardPage {
  return {
    experiencePageId:   null,
    experienceName:     name,
    country:            hubCountry(pageSlug) ?? '',
    responseSlaHours:   24,
    licenseUrl:         null,
    offerMode:          'custom',
    currency:           'EUR',
    fromTotalCents:     null,
    priceFromCents:     null,
    priceToCents:       null,
    minDays:            LANDING_MIN_DAYS,
    maxDays:            null,
    maxAnglersPerGuide: 2,
    pageSlug,
    selectedOption:     option,
    pickDays:           true,
    formType:           'inquiry_form',
  }
}

/** The form's options, in the panel's order: every item; its offer when that offer resolves (is active). */
export function inquiryChoices(data: InquiryFormData, refs: LandingRefs, pageSlug: string): OfferChoice[] {
  return data.items.map((item, i) => {
    const offer = item.offer_id != null ? refs.offers[item.offer_id.toLowerCase()] : undefined
    const key = `option-${i}`
    if (offer == null) {
      return { key, offerId: null, label: item.label, guideFirstName: null, wizard: noOfferWizard(pageSlug, item.label, item.label) }
    }
    return {
      key,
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
        // 1 day, never the offer's `min_days` (3 on the local seed's "Salmon Week" blocked a
        // one-day inquiry on a day-trip page).
        minDays:            LANDING_MIN_DAYS,
        maxDays:            offer.maxDays,
        maxAnglersPerGuide: offer.maxAnglersPerGuide,
        pageSlug,
        selectedOption:     item.label,
        pickDays:           true,
        formType:           'inquiry_form',
      },
    }
  })
}

export function renderInquiryForm(data: InquiryFormData, ctx: SectionContext) {
  return {
    node: (
      <div className="flex flex-wrap items-start gap-x-12 gap-y-7">
        {/* Design pass 2 (tj 2026-12-13): "Your trip so far" under the heading, from lg up; the form
            takes the rest of the row. */}
        <div className="flex flex-[1_1_260px] flex-col gap-7 lg:max-w-[300px]">
          <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
          <OfferChoiceSummary />
        </div>
        <OfferChoiceForm />
      </div>
    ),
  }
}
