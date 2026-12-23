/** The two forms a newsletter sign-up can come from (CHECK newsletter_signups_list_valid, FA-7.20). */
export const NEWSLETTER_LISTS = ['news', 'season_one_crew'] as const
export type NewsletterList = (typeof NEWSLETTER_LISTS)[number]

/**
 * The consent beside the checkbox of the inquiry forms (FA-7.21, tj 2026-12-22). The form shows it and
 * the server stores it, both from here; the browser never sends it.
 */
export const INQUIRY_NEWSLETTER_CONSENT =
  'Send me FjordAnglers news by email: new trips, open dates and reports from the water. Unsubscribe anytime.'
