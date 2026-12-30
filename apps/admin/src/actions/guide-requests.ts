'use server'

import { dataChanged } from '@/lib/data-changed'
import { after } from 'next/server'
import { z } from 'zod'
import { requireStaff } from '@fa/db/auth/guards'
import { readGuideCalendar, type GuideCalendar } from '@fa/db/guides/calendar'
import { createServiceClient } from '@fa/db/server'
import { sendGuideRequest, type GuideRequestPushJob } from '@fa/core/guide-requests/send'
import { applyGuideRequest } from '@fa/core/inquiries/guide-asked'
import { RequestedDatesSchema, saveRequestedDates } from '@fa/core/inquiries/requested-dates'
import { askSite, publicSiteUrl } from '@/lib/cms/public-site'
import { funnelDeps } from '@/lib/core-deps'

// "Ask guide" on the inquiry card (FA-A.27): who is calling, then the shape of the input, then @fa/core.
// The request link is in the answer once and nowhere else: not logged, not in an event or an address.
// The push goes out through the site, which holds the push keys, after the answer; it never fails the send.

const NOTE_MAX = 500

const AskGuideInput = z.strictObject({
  inquiryId: z.uuid(),
  guideId:   z.uuid(),
  dates:     RequestedDatesSchema,
  /** WhatsApp text only; plain text. */
  note:      z.string().trim().max(NOTE_MAX),
  /** `whatsapp` only counts when the guide has a number; otherwise the request goes through the app. */
  via:       z.enum(['app', 'whatsapp']),
})

export type AskGuideAnswer =
  | { ok: true; channel: 'whatsapp' | 'app'; waUrl: string | null; link: string; warning: string | null }
  | { ok: false; message: string }

const SEND_ERRORS = {
  no_whatsapp_number: 'This guide has no WhatsApp number.',
  guide_not_found:    'Guide not found.',
  inquiry_not_found:  'Inquiry not found.',
} as const

async function refresh(inquiryId: string): Promise<void> {
  await dataChanged('/inquiries')
  await dataChanged(`/inquiries/${inquiryId}`)
}

/** The push, after the answer: the site checks the link against the request and pushes. Never throws. */
async function pushThroughSite(job: GuideRequestPushJob, actorId: string): Promise<void> {
  try {
    await askSite('/api/guide-request-push', { inquiryId: job.inquiryId, requestId: job.requestId, actorId, path: job.path }, 15_000)
  } catch (error) {
    // Name only: an answer could echo what it was sent.
    console.error(`[admin/guide-requests] request ${job.requestId}: the push did not go out (${error instanceof Error ? error.name : 'unknown'}); the request itself was sent`)
  }
}

export async function askGuide(input: unknown): Promise<AskGuideAnswer> {
  const { userId } = await requireStaff()
  const parsed = AskGuideInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: 'Not sent: this request is not valid.' }
  const { inquiryId, guideId, dates, note, via } = parsed.data
  const client = createServiceClient()

  try {
    await saveRequestedDates(client, { inquiryId, dates, adminId: userId })
  } catch (error) {
    console.error('[admin/guide-requests] the dates could not be saved:', error instanceof Error ? error.message : 'unknown error')
    await refresh(inquiryId)
    return { ok: false, message: 'Not sent: the dates could not be saved. Please try again.' }
  }

  let result: Awaited<ReturnType<typeof sendGuideRequest>>
  try {
    result = await sendGuideRequest(client, {
      inquiryId, guideId, adminId: userId, appUrl: publicSiteUrl(), via, withoutNumber: 'app', note: via === 'whatsapp' ? note : null,
    }, {
      // after() keeps the function alive until the push has gone out (Vercel: waitUntil).
      schedulePush: job => after(() => pushThroughSite(job, userId)),
    })
  } catch (error) {
    console.error('[admin/guide-requests] the request could not be sent:', error instanceof Error ? error.name : 'unknown error')
    await refresh(inquiryId)
    return { ok: false, message: 'Not sent. Please try again.' }
  }
  if (!result.ok) {
    await refresh(inquiryId)
    return { ok: false, message: SEND_ERRORS[result.reason] }
  }

  // Waiting guide, whatever AI_PHASE_ENABLED says (tj, FA-A.27). The request stands even when this fails.
  let warning = result.previousStillActive ? 'The previous link is still active — withdraw it in the old panel.' : null
  try {
    await applyGuideRequest(client, inquiryId, funnelDeps)
  } catch (error) {
    console.error(`[admin/guide-requests] ${inquiryId}: phase not changed after a request (${error instanceof Error ? error.name : 'unknown'})`)
    warning = 'The request was sent, but the phase did not change. Set it to Waiting guide by hand.'
  }

  await refresh(inquiryId)
  return { ok: true, channel: result.channel, waUrl: result.waUrl, link: result.link, warning }
}

/** The calendar of the one guide chosen in "Ask guide" (FA-A.46); null when it could not be read. */
export async function guideCalendar(guideId: unknown): Promise<GuideCalendar | null> {
  await requireStaff()
  const parsed = z.uuid().safeParse(guideId)
  if (!parsed.success) return null
  try {
    return await readGuideCalendar(parsed.data)
  } catch (error) {
    console.error('[admin/guide-requests] the calendar could not be read:', error instanceof Error ? error.message : 'unknown error')
    return null
  }
}
