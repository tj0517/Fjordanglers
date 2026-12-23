/**
 * POST /api/newsletter — a sign-up from /2027 (FA-7.20): kept unconfirmed, and a mail with the
 * confirmation link goes to the address.
 *
 * The answer to a valid request is always the same, so it never tells whether an address is a client's
 * or already signed up. The consent text is read from the page here, not taken from the browser.
 * Rate limited per client address before the body is read, and per e-mail once it is valid.
 *
 * While the page is off, only the preview takes sign-ups (tj 2026-12-22): an admin's session or the
 * panel's signed link, checked here exactly as /2027/preview checks it. The link's token is used for
 * that check only: never logged, stored or mailed.
 */
import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { requestSignup } from '@fa/db/newsletter'
import { getSeasonPage, getSeasonPagePreview } from '@fa/db/season-page'
import { PREVIEW_PARAM } from '@fa/db/shared/cms/preview'
import { NEWSLETTER_LISTS } from '@fa/db/shared/newsletter'
import { crewOfferOpen, SEASON_PAGE_PATH, type SeasonPageTexts } from '@fa/db/shared/season-page/texts'
import { getAppUrl } from '@/lib/app-url'
import { previewAccess } from '@/lib/cms/preview-access'
import { sendNewsletterConfirmEmail } from '@/lib/email'
import { askAgainIfOptedOut } from '@/lib/newsletter/consent'
import { checkEmailLimit, checkIpLimit, clientIpFromHeaders, type RateLimitDecision } from '@/lib/rate-limit/inquiries'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const bodySchema = z.object({
  email: z.string().trim().max(254).pipe(z.email()),
  list: z.enum(NEWSLETTER_LISTS),
  /** The hidden field: a person leaves it empty. */
  website: z.unknown().optional(),
  /** The preview's signed link, when the form is in /2027/preview. Proves nothing until it is verified. */
  [PREVIEW_PARAM]: z.unknown().optional(),
})

/** The page the form is on: the public one, or while it is off, the preview for whoever may open it. */
async function pageOf(link: unknown): Promise<SeasonPageTexts | null> {
  const live = await getSeasonPage()
  if (live != null) return live
  const access = await previewAccess(typeof link === 'string' ? { [PREVIEW_PARAM]: link } : {})
  return access == null ? null : getSeasonPagePreview(access.link?.grant)
}

const ok = () => NextResponse.json({ ok: true })
const refused = (limit: Extract<RateLimitDecision, { blocked: true }>) =>
  NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } })

export async function POST(request: NextRequest): Promise<NextResponse> {
  const byIp = await checkIpLimit(clientIpFromHeaders(request.headers), 'newsletter')
  if (byIp.blocked) return refused(byIp)

  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid email' }, { status: 400 })
  const { email, list, website, [PREVIEW_PARAM]: link } = parsed.data
  if (typeof website === 'string' && website !== '') return ok()

  const byEmail = await checkEmailLimit(email, 'newsletter')
  if (byEmail.blocked) return refused(byEmail)

  try {
    const texts = await pageOf(link)
    // Hidden page without preview access, or an offer that has ended: there is no form to have come from.
    if (texts == null || (list === 'season_one_crew' && !crewOfferOpen(texts))) return NextResponse.json({ error: 'Closed' }, { status: 410 })
    const consentText = list === 'season_one_crew' ? texts.crewConsent : texts.signConsent
    // For every address alike, so the time of the answer tells nothing either.
    await askAgainIfOptedOut(email, list)
    const token = await requestSignup({ email, list, consentText, sourcePath: SEASON_PAGE_PATH })
    await sendNewsletterConfirmEmail({ to: email, texts, confirmUrl: `${await getAppUrl()}/newsletter/confirm/${token}` })
    return ok()
  } catch (error) {
    console.error('[newsletter] sign-up failed:', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Failed' }, { status: 500 })
  }
}
