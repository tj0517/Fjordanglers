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
 * The fewest days of fishing an inquiry from each form may ask for (design pass 2, tj 2026-12-09) —
 * by the form, never by the offer behind it: the day-trip form (day-trips, salmon-day) takes one day
 * or several separate days; "Plan your trip" (multi-day) at least 2; "Get my suggestion" any. The
 * form's UI, its own validation and the inquiry API (`form_type`) all read this one table.
 */
export const FORM_MIN_DAYS: Readonly<Record<NoOfferFormType, number>> = { inquiry_form: 1, plan_form: 2, suggestion: 1 }
