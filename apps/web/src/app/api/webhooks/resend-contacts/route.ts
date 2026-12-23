/**
 * POST /api/webhooks/resend-contacts — Resend's `contact.updated` (FA-7.22): someone who unsubscribed
 * leaves our list at once, not only before the next send (which reads the same thing by itself).
 *
 * Signed (svix); no secret configured = every call is refused. The message only says whose contact to
 * look at: what happens is decided by what Resend says at that moment, so a repeated message changes
 * nothing. An error is answered with 500 and Resend tries again.
 */
import { z } from 'zod'
import { env } from '@/lib/env'
import { applyOptOut } from '@/lib/newsletter/audience'
import { newsletterSegment } from '@/lib/newsletter/send'
import { svixSignatureOk } from '@/lib/svix-signature'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const BODY_MAX_BYTES = 100_000
const eventSchema = z.object({ type: z.literal('contact.updated'), data: z.object({ email: z.email().max(320), unsubscribed: z.boolean() }) })

export async function POST(req: Request): Promise<Response> {
  const secret = env.RESEND_CONTACTS_WEBHOOK_SECRET?.trim()
  const raw = await req.text().catch(() => '')
  if (!secret || raw.length > BODY_MAX_BYTES || !svixSignatureOk(req.headers, raw, secret)) return new Response('Invalid signature', { status: 401 })

  let json: unknown = null
  try { json = JSON.parse(raw) } catch { /* not an event we know */ }
  const event = eventSchema.safeParse(json)
  const segmentId = newsletterSegment()
  if (!event.success || !event.data.data.unsubscribed || segmentId == null) return Response.json({ result: 'nothing' })

  try {
    return Response.json({ result: await applyOptOut(event.data.data.email.trim().toLowerCase(), segmentId) })
  } catch (error) {
    console.error('[resend-contacts] failed:', error instanceof Error ? error.message : 'unknown error')
    return new Response('Try again', { status: 500 })
  }
}
