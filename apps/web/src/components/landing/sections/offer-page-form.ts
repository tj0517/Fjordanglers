/**
 * The inquiry form on an offer's CMS page (FA-7.13, tj 2026-12-16 decision A, point 4): it always files
 * against this page's offer, with the offer's rules — whatever the `inquiry_form` section's options say.
 *
 * On a page built from sections an option may point at an offer, or at none (FA-7.04, design pass 2),
 * and with no option the form files with no offer under the landing day rule (`noOfferWizard`). On an
 * offer page neither applies: every option keeps only its label, sent as `selected_option`; the offer,
 * its min/max days and anglers per guide are the page's own. No `form_type` and no `pageSlug`: the
 * inquiry is an offer inquiry, and the funnel provider sends `page_slug` (the plain offer slug) and
 * `page_version = 3`, as v1/v2 send theirs.
 */
import type { InquiryWizardPage } from '@/components/inquiry-wizard/inquiry-wizard'
import type { LandingRefs, LandingSection } from '@fa/db/shared/landing/page'
import { inquiryFormSchema } from '@fa/db/shared/landing/section-types'
import { formTexts } from '@fa/db/shared/forms/form-texts'
import type { PageInquiryForm } from './offer-choice'

/** What the form runs on for the offer (built by the route from the offer read). */
export type OfferPageWizard = Omit<InquiryWizardPage, 'pageSlug' | 'selectedOption' | 'formType' | 'experiencePageId'> & {
  experiencePageId: string
}

/**
 * The page-wide form of an offer page: the first visible `inquiry_form` that parses — the same one
 * `pageInquiryForm` would pick — or null when the page has none.
 */
export function offerPageInquiryForm(sections: LandingSection[], refs: LandingRefs, wizard: OfferPageWizard): PageInquiryForm | null {
  for (const section of sections) {
    if (section.type !== 'inquiry_form' || !section.visible) continue
    const parsed = inquiryFormSchema.safeParse({
      eyebrow: section.eyebrow,
      heading: section.heading,
      subtitle: section.subtitle,
      body: section.body,
      photos: section.photos,
      items: section.items,
      form_texts: section.formTexts ?? {},
    })
    if (!parsed.success) continue
    const details = { species: refs.species ?? [], texts: formTexts(parsed.data.form_texts) }
    const base: InquiryWizardPage = { ...wizard, ...details }
    const guideFirstName = refs.offers[wizard.experiencePageId.toLowerCase()]?.guideFirstName ?? null
    return {
      choices: parsed.data.items.map((item, i) => ({
        key: `option-${i}`,
        // Always this page's offer: an option's own `offer_id` is ignored here.
        offerId: wizard.experiencePageId,
        label: item.label,
        guideFirstName,
        wizard: { ...base, selectedOption: item.label },
      })),
      base,
    }
  }
  return null
}
