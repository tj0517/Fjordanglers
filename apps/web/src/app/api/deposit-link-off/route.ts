/**
 * POST /api/deposit-link-off — the new panel (a separate deployment, without a Stripe key) asks to switch
 * off the deposit link of an inquiry, before it records a deposit paid outside the link (FA-A.23).
 *
 * `Authorization: Bearer <PANEL_SITE_SECRET>`, as in /api/cms-refresh. The body is exactly an inquiry and
 * the link that inquiry holds: any other link is refused, so a caller can switch off a deposit link and
 * nothing else. The row of the inquiry is not changed here; the panel does that after a 200.
 *
 * With `closePages` (FA-A.38, before the inquiry is deleted) the payment pages opened from the link are
 * closed too; 409 when the client has paid through it.
 */
import { createServiceClient } from '@fa/db/server'
import { panelSiteSecret, sameSecret } from '@fa/db/cms/shared-secret'
import { SwitchOffLinkInput } from '@fa/core/inquiries/screen-input'
import { closeLinkPages, LinkPaidError, switchOffInquiryLink } from '@fa/core/stripe/deposit-link'
import { stripe } from '@/lib/core-deps'

export const dynamic = 'force-dynamic'

const answer = (status: number, body: { ok: true } | { error: string }) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function POST(req: Request): Promise<Response> {
  const secret = panelSiteSecret()
  const given = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1]
  if (secret == null || given == null || !sameSecret(given, secret)) return answer(401, { error: 'Unauthorized' })

  const parsed = SwitchOffLinkInput.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return answer(400, { error: 'Unknown link' })

  try {
    const done = await switchOffInquiryLink(createServiceClient(), stripe, parsed.data)
    if (done && parsed.data.closePages) await closeLinkPages(stripe, parsed.data.linkId)
    return done ? answer(200, { ok: true }) : answer(404, { error: 'This is not the payment link of this inquiry' })
  } catch (err) {
    if (err instanceof LinkPaidError) return answer(409, { error: err.message })
    console.error('[deposit-link-off]', err instanceof Error ? err.message : err)
    return answer(502, { error: 'Stripe did not switch the link off' })
  }
}
