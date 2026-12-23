/**
 * The footer of every newsletter (FA-7.22): its texts are edited in the panel and stored in
 * `site_pages`, row `newsletter`. The unsubscribe link and the company's name and address are always
 * there, so none of the three can be saved empty.
 */
import { z } from 'zod'

export const NEWSLETTER_FOOTER_SLUG = 'newsletter'

const lines = (max: number) => z.string().trim().min(1).max(max).refine(value => !/\{\{|\}\}/.test(value))
export const newsletterFooterSchema = z.strictObject({
  footerReason:      lines(300),
  footerUnsubscribe: lines(60).regex(/^[^\r\n]*$/),
  /** The name on the first line, the address under it. */
  footerCompany:     lines(300).regex(/\S\s*\n\s*\S/),
})
export type NewsletterFooter = z.infer<typeof newsletterFooterSchema>
