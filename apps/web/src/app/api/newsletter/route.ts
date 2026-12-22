/**
 * POST /api/newsletter — a sign-up from /2027 (FA-7.20): kept unconfirmed, and a mail with the
 * confirmation link goes to the address.
 *
 * The answer to a valid request is always the same, so it never tells whether an address is a client's
 * or already signed up. The consent text is read from the page here, not taken from the browser.
 * Rate limited per client address before the body is read, and per e-mail once it is valid.
 */
import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { requestSignup } from '@fa/db/newsletter'
import { getSeasonPage } from '@fa/db/season-page'
import { NEWSLETTER_LISTS } from '@fa/db/shared/newsletter'
import { crewOfferOpen, SEASON_PAGE_PATH } from '@fa/db/shared/season-page/texts'
import { getAppUrl } from '@/lib/app-url'
import { sendNewsletterConfirmEmail } from '@/lib/email'
import { checkEmailLimit, checkIpLimit, clientIpFromHeaders, type RateLimitDecision } from '@/lib/rate-limit/inquiries'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const bodySchema = z.object({
  email: z.string().trim().max(254).pipe(z.email()),
  list: z.enum(NEWSLETTER_LISTS),
  /** The hidden field: a person leaves it empty. */
  website: z.unknown().optional(),
})

const ok = () => NextResponse.json({ ok: true })
const refused = (limit: Extract<RateLimitDecision, { blocked: true }>) =>
  NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } })

export async function POST(request: NextRequest): Promise<NextResponse> {
  const byIp = await checkIpLimit(clientIpFromHeaders(request.headers), 'newsletter')
  if (byIp.blocked) return refused(byIp)

  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid email' }, { status: 400 })
  const { email, list, website } = parsed.data
  if (typeof website === 'string' && website !== '') return ok()

  const byEmail = await checkEmailLimit(email, 'newsletter')
  if (byEmail.blocked) return refused(byEmail)

  try {
    const texts = await getSeasonPage()
    // Hidden page, or an offer that has ended: there is no form to have come from.
    if (texts == null || (list === 'season_one_crew' && !crewOfferOpen(texts))) return NextResponse.json({ error: 'Closed' }, { status: 410 })
    const consentText = list === 'season_one_crew' ? texts.crewConsent : texts.signConsent
    const token = await requestSignup({ email, list, consentText, sourcePath: SEASON_PAGE_PATH })
    await sendNewsletterConfirmEmail({ to: email, texts, confirmUrl: `${await getAppUrl()}/newsletter/confirm/${token}` })
    return ok()
  } catch (error) {
    console.error('[newsletter] sign-up failed:', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Failed' }, { status: 500 })
  }
}
