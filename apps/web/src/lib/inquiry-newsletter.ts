/**
 * The newsletter checkbox of the inquiry forms, server side (FA-7.21): the sign-up of /2027
 * (`newsletter_signups`, FA-7.20) asked for beside an inquiry that is already saved. The address is kept
 * unconfirmed and gets the same confirmation mail, whether /2027 is on or off.
 *
 * Never throws, and answers nothing: an inquiry does not fail, wait or read differently because of the
 * newsletter. The route runs it after the response. The log says what failed, without the address or the
 * token.
 */

import type { createServiceClient } from '@fa/db/server'
import { getLandingInquiryTarget, isPublicPageOfOffer } from '@fa/db/landing-queries'
import { requestSignupUnlessConfirmed } from '@fa/db/newsletter'
import { getSeasonPageTexts } from '@fa/db/season-page'
import type { NoOfferFormType } from '@fa/db/shared/landing/form-rules'
import { INQUIRY_NEWSLETTER_CONSENT } from '@fa/db/shared/newsletter'
import { sendNewsletterConfirmEmail } from '@/lib/email'
import { env } from '@/lib/env'
import { askAgainIfOptedOut } from '@/lib/newsletter/consent'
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

/** An address or a confirmation link that a failure's own message may quote. */
function withoutPersonalData(message: string): string {
  return message.replace(/[^\s<>"'`]+@[^\s<>"'`]+/g, '[address]').replace(/[A-Za-z0-9_-]{43,}/g, '[token]')
}

export async function signUpFromInquiry(db: Db, { email, ip, page }: { email: string; ip: string | null; page: InquiryPage }): Promise<void> {
  try {
    // The counters of the newsletter form: over them the sign-up is skipped, the inquiry is in.
    if ((await checkIpLimit(ip, 'newsletter')).blocked || (await checkEmailLimit(email, 'newsletter')).blocked) {
      console.warn('[newsletter] sign-up from an inquiry skipped: rate limit')
      return
    }
    const [sourcePath, texts] = await Promise.all([sourcePathOf(db, page), getSeasonPageTexts()])
    // Without the mail's words nobody could confirm, so nothing is kept either.
    if (sourcePath == null || texts == null) throw new Error(sourcePath == null ? 'the page is unknown' : 'no texts for the mail')

    await askAgainIfOptedOut(email, 'news')
    const token = await requestSignupUnlessConfirmed({ email, list: 'news', consentText: INQUIRY_NEWSLETTER_CONSENT, sourcePath })
    if (token == null) return
    await sendNewsletterConfirmEmail({ to: email.trim(), texts, confirmUrl: `${env.NEXT_PUBLIC_APP_URL}/newsletter/confirm/${token}` })
  } catch (error) {
    console.error('[newsletter] sign-up from an inquiry failed:', withoutPersonalData(error instanceof Error ? error.message : 'unknown error'))
  }
}
