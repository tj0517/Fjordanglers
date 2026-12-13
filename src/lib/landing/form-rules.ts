/**
 * The rules of the inquiry forms on pages built from sections — no zod here, so the public forms
 * (client components) can read them without shipping the section schemas (FA-1.92's split).
 */

/**
 * The section types that take an inquiry with no offer (FA-7.08 `plan_form`; FA-7.07 `suggestion`,
 * tj decision 1; design pass 2, tj 2026-12-09: `inquiry_form` too — its options are labels, the
 * offer is optional): the inquiry API accepts one only from a visible page with a visible section
 * of one of these types (`getLandingInquiryTarget`).
 */
export const NO_OFFER_FORM_TYPES = ['plan_form', 'suggestion', 'inquiry_form'] as const
export type NoOfferFormType = typeof NO_OFFER_FORM_TYPES[number]

/**
 * Days of fishing (design pass 2, tj 2026-12-09, second pass): every form on these pages takes an
 * inquiry from ONE day up — no form has a minimum of its own, and an offer's `min_days` never
 * blocks one (it is the offer page's default, not a rule for an inquiry).
 */
export const LANDING_MIN_DAYS = 1
