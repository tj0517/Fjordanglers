'use server'

import { dataChanged } from '@/lib/data-changed'
import { z } from 'zod'
import { requireStaff } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import { CareError, changeTripDates, confirmTripDates, markCareContactDone } from '@fa/core/inquiries/care-write'
import { readGuideNotice } from '@fa/core/inquiries/guide-notice'
import { ChangeTripDatesInput, ConfirmTripDatesInput, MarkCareDoneInput } from '@fa/core/inquiries/screen-input'
import { notifyGuideOfDatesFromSite } from '@/lib/core-deps'
import { blockText, NOT_NOTIFIED } from '@/lib/offer-notice'
import type { DatesResult, SaveResult } from '@/lib/save-result'
import { tellGuide } from '@/lib/tell-guide'

// "Opieka" (FA-A.29). Each action: who is calling, then the shape of the input, then one @fa/core
// function with that person's id. Arguments are `unknown`: anyone can post anything to a server action.

const NotifyInput = z.object({ inquiryId: z.uuid() })

const BAD_INPUT: SaveResult = { ok: false, reason: 'refused', message: 'Not saved: this value is not valid.' }

async function save(inquiryId: string, write: () => Promise<void>): Promise<SaveResult> {
  let result: SaveResult = { ok: true }
  try {
    await write()
  } catch (error) {
    if (error instanceof CareError) result = { ok: false, reason: error.stale ? 'stale' : 'refused', message: error.message }
    else {
      console.error('[admin/care] save failed:', error instanceof Error ? error.message : error)
      result = { ok: false, reason: 'refused', message: 'Not saved. Please try again.' }
    }
  }
  await dataChanged('/care')
  await dataChanged('/inquiries')
  await dataChanged(`/inquiries/${inquiryId}`)
  return result
}

export async function confirmDates(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = ConfirmTripDatesInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, start, end } = parsed.data
  return save(inquiryId, () => confirmTripDates(createServiceClient(), inquiryId, { start, end, actor: { kind: 'admin', id: userId } }))
}

/** Confirmed dates changed on the card (FA-A.38). Nobody is notified by it: the answer says whether to ask. */
export async function changeDates(input: unknown): Promise<DatesResult> {
  const { userId } = await requireStaff()
  const parsed = ChangeTripDatesInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, from, to } = parsed.data
  const client = createServiceClient()
  const result = await save(inquiryId, () => changeTripDates(client, inquiryId, { from, to, actor: { kind: 'admin', id: userId } }))
  if (!result.ok) return result
  try {
    const { blocked, guide } = await readGuideNotice(client, inquiryId)
    return guide == null ? result : { ...result, ask: { reason: blocked == null ? null : blockText(blocked, guide.name) } }
  } catch (error) {
    // The dates are saved. "Notify" checks everything again before it sends.
    console.error('[admin/care] the guide\'s notifications could not be read:', error instanceof Error ? error.message : 'unknown error')
    return { ...result, ask: { reason: null } }
  }
}

/** "Notify" after "Change dates" (FA-A.38): one push to the guide with the dates confirmed now. */
export async function notifyGuideOfDates(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = NotifyInput.safeParse(input)
  if (!parsed.success) return NOT_NOTIFIED
  const { inquiryId } = parsed.data
  return tellGuide(inquiryId, () => notifyGuideOfDatesFromSite(inquiryId, userId))
}

export async function markDone(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = MarkCareDoneInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, contact } = parsed.data
  return save(inquiryId, () => markCareContactDone(createServiceClient(), inquiryId, { contact, actor: { kind: 'admin', id: userId } }))
}
