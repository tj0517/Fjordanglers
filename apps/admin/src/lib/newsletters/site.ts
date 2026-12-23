import { NEWSLETTER_SITE_PATH, type NewsletterRequest } from '@fa/db/shared/newsletter/site'
import { askSite, SiteError } from '@/lib/cms/public-site'

/** What is asked of a shape, whichever copy of zod made it. */
type Shape<T> = { safeParse: (value: unknown) => { success: true; data: T } | { success: false } }

/**
 * Asks the site, which owns the mail, the pictures and the Resend key (FA-7.22). Null: no usable
 * answer. For a send that means "we do not know", so the caller must not say that nothing went out.
 */
export async function askNewsletterSite<T>(request: NewsletterRequest, schema: Shape<T>, timeoutMs = 30_000): Promise<T | null> {
  try {
    const parsed = schema.safeParse(await askSite(NEWSLETTER_SITE_PATH, request, timeoutMs))
    if (parsed.success) return parsed.data
    console.error(`[newsletter] ${request.op}: the site gave an answer we cannot read`)
  } catch (error) {
    console.error(`[newsletter] ${request.op}:`, error instanceof SiteError ? `the site answered ${error.status}` : error instanceof Error ? error.message : 'unknown error')
  }
  return null
}
