'use server'

import { dataChanged } from '@/lib/data-changed'
import { z } from 'zod'
import { requireStaff } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import { CareError } from '@fa/core/inquiries/care-write'
import type { OfferBrief } from '@fa/core/offers/offer-brief'
import {
  askForOffer, changeOfferDeadline, markOfferReady, markOfferSent, OfferDeadlineInput, OfferRequestInput, OfferRequestRef,
  retryOfferEmail, settleOfferEmail, withdrawOfferRequest,
} from '@fa/core/offers/offer-requests'
import { mailOfferRequestFromSite, readOfferBriefOnSite } from '@/lib/core-deps'
import type { SaveResult } from '@/lib/save-result'

// The order of an offer (FA-A.42): the card's form and the buttons of "Today". Each action: who is
// calling, then the shape of the input, then one @fa/core function with that person's id. Arguments are
// `unknown`: anyone can post anything to a server action. The site, which holds the AI and Resend keys,
// reads the conversation and sends the mail.

const NOT_VALID = 'Not saved: this value is not valid.'
const BriefInput = z.object({ inquiryId: z.uuid() })

/** The proposal for the form. Nothing is written: no order, no mail, no event. */
export async function readBriefForOffer(input: unknown): Promise<{ ok: true; brief: OfferBrief } | { ok: false }> {
  const { userId } = await requireStaff()
  const parsed = BriefInput.safeParse(input)
  if (!parsed.success) return { ok: false }
  try {
    return { ok: true, brief: await readOfferBriefOnSite(parsed.data.inquiryId, userId) }
  } catch (error) {
    console.error('[admin/offer-request] the conversation was not read:', error instanceof Error ? error.name : 'unknown error')
    return { ok: false }
  }
}

async function save(inquiryId: string, write: () => Promise<void>): Promise<SaveResult> {
  let result: SaveResult = { ok: true }
  try {
    await write()
  } catch (error) {
    if (error instanceof CareError) result = { ok: false, reason: error.stale ? 'stale' : 'refused', message: error.message }
    else {
      console.error('[admin/offer-request] failed:', error instanceof Error ? error.message : 'unknown error')
      result = { ok: false, reason: 'refused', message: 'Not saved. Please try again.' }
    }
  }
  await dataChanged('/today')
  await dataChanged(`/inquiries/${inquiryId}`)
  return result
}

/**
 * One try of the mail. The order stands whatever happens to it: a failure is recorded and the card offers
 * "Send again". A site that did not answer in time may still send it, so nothing is recorded then; without
 * a word from the site for two minutes it counts as failed.
 */
async function mail(ref: OfferRequestRef, userId: string): Promise<void> {
  try {
    await mailOfferRequestFromSite(ref.inquiryId, ref.requestId, userId)
  } catch (error) {
    console.error('[admin/offer-request] the mail did not go out:', ref.requestId, error instanceof Error ? error.message : 'unknown error')
    if (error instanceof Error && error.name === 'TimeoutError') return
    await settleOfferEmail(createServiceClient(), ref, false).catch((failed: unknown) => {
      console.error('[admin/offer-request] not recorded either:', failed instanceof Error ? failed.message : 'unknown error')
    })
  }
}

/** "Accept and ask". */
export async function acceptAndAsk(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = OfferRequestInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  const { inquiryId } = parsed.data
  return save(inquiryId, async () => {
    const requestId = await askForOffer(createServiceClient(), { ...parsed.data, actor: { kind: 'admin', id: userId } })
    await mail({ inquiryId, requestId }, userId)
  })
}

/** "Send again". */
export async function sendRequestMailAgain(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = OfferRequestRef.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  return save(parsed.data.inquiryId, async () => {
    await retryOfferEmail(createServiceClient(), { ...parsed.data, actor: { kind: 'admin', id: userId } })
    await mail(parsed.data, userId)
  })
}

export async function changeDeadline(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = OfferDeadlineInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  return save(parsed.data.inquiryId, () => changeOfferDeadline(createServiceClient(), { ...parsed.data, actor: { kind: 'admin', id: userId } }))
}

export async function withdrawRequest(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = OfferRequestRef.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  return save(parsed.data.inquiryId, () => withdrawOfferRequest(createServiceClient(), { ...parsed.data, actor: { kind: 'admin', id: userId } }))
}

/** "Offer ready". */
export async function offerIsReady(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = OfferRequestRef.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  return save(parsed.data.inquiryId, () => markOfferReady(createServiceClient(), { ...parsed.data, actor: { kind: 'admin', id: userId } }))
}

/** "Mark as sent". */
export async function offerWasSent(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = OfferRequestRef.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  return save(parsed.data.inquiryId, () => markOfferSent(createServiceClient(), { ...parsed.data, actor: { kind: 'admin', id: userId } }))
}
