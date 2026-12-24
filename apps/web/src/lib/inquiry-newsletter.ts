/**
 * The newsletter checkbox of the inquiry forms, server side (FA-7.21): the sign-up of /2027
 * (`newsletter_signups`, FA-7.20) asked for beside an inquiry that is already saved. The tick is the
 * consent: the address is on the list at once, with no confirmation mail (FA-7.23, tj 2026-12-24). Someone
 * who unsubscribed before and ticks the box again is back on the list.
 *
 * Never throws, and answers nothing: an inquiry does not fail, wait or read differently because of the
 * newsletter. The route runs it after the response. The log says what failed, without the address.
 */

import type { createServiceClient } from '@fa/db/server'
import { getLandingInquiryTarget, isPublicPageOfOffer } from '@fa/db/landing-queries'
import { signUpConfirmed } from '@fa/db/newsletter'
import type { NoOfferFormType } from '@fa/db/shared/landing/form-rules'
import { INQUIRY_NEWSLETTER_CONSENT } from '@fa/db/shared/newsletter'
import { askAgainIfOptedOut, recordConsent } from '@/lib/newsletter/consent'
import { checkEmailLimit, checkIpLimit } from '@/lib/rate-limit/inquiries'

type Db = ReturnType<typeof createServiceClient>

/** Where the inquiry was sent from. `pageSlug` and `formType` are the request's word: checked below. */
export type InquiryPage = {
  /** The offer the inquiry is about, or null when it came from a page with no offer. */
  offer: { id: string; slug: string } | null
  pageSlug: string | null
  formType: NoOfferFormType | null
}

/** The page's path: the one the request names when it really carries the form, else the offer's own. */
async function sourcePathOf(db: Db, { offer, pageSlug, formType }: InquiryPage): Promise<string | null> {
  if (pageSlug != null) {
    if (formType != null && await getLandingInquiryTarget(db, pageSlug, formType) != null) return `/${pageSlug}`
    if (offer != null && await isPublicPageOfOffer(db, pageSlug, offer.id)) return `/${pageSlug}`
  }
  return offer == null ? null : `/experiences/${offer.slug}`
}

/** A failure's own message may quote the address. */
function withoutAddress(message: string): string {
  return message.replace(/[^\s<>"'`]+@[^\s<>"'`]+/g, '[address]')
}

export async function signUpFromInquiry(db: Db, { email, ip, page }: { email: string; ip: string | null; page: InquiryPage }): Promise<void> {
  try {
    // The counters of the newsletter form: over them the sign-up is skipped, the inquiry is in.
    if ((await checkIpLimit(ip, 'newsletter')).blocked || (await checkEmailLimit(email, 'newsletter')).blocked) {
      console.warn('[newsletter] sign-up from an inquiry skipped: rate limit')
      return
    }
    const sourcePath = await sourcePathOf(db, page)
    if (sourcePath == null) throw new Error('the page is unknown')

    // Takes back a consent from before an opt-out, so that this tick counts as the new one.
    await askAgainIfOptedOut(email, 'news')
    const added = await signUpConfirmed({ email, list: 'news', consentText: INQUIRY_NEWSLETTER_CONSENT, sourcePath })
    if (added) await recordConsent(email.trim().toLowerCase())
  } catch (error) {
    console.error('[newsletter] sign-up from an inquiry failed:', withoutAddress(error instanceof Error ? error.message : 'unknown error'))
  }
}
