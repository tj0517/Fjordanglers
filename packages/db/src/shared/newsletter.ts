/** The two forms a newsletter sign-up can come from (CHECK newsletter_signups_list_valid, FA-7.20). */
export const NEWSLETTER_LISTS = ['news', 'season_one_crew'] as const
export type NewsletterList = (typeof NEWSLETTER_LISTS)[number]
