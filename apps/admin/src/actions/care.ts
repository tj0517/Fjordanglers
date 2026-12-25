'use server'

import { revalidatePath } from 'next/cache'
import { requireStaff } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import { CareError, changeTripDates, confirmTripDates, markCareContactDone } from '@fa/core/inquiries/care-write'
import { ChangeTripDatesInput, ConfirmTripDatesInput, MarkCareDoneInput } from '@fa/core/inquiries/screen-input'
import type { SaveResult } from '@/lib/save-result'

// "Opieka" (FA-A.29). Each action: who is calling, then the shape of the input, then one @fa/core
// function with that person's id. Arguments are `unknown`: anyone can post anything to a server action.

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
  revalidatePath('/care')
  revalidatePath('/inquiries')
  revalidatePath(`/inquiries/${inquiryId}`)
  return result
}

export async function confirmDates(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = ConfirmTripDatesInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, start, end } = parsed.data
  return save(inquiryId, () => confirmTripDates(createServiceClient(), inquiryId, { start, end, actor: { kind: 'admin', id: userId } }))
}

/** Confirmed dates changed on the card (FA-A.38). */
export async function changeDates(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = ChangeTripDatesInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, from, to } = parsed.data
  return save(inquiryId, () => changeTripDates(createServiceClient(), inquiryId, { from, to, actor: { kind: 'admin', id: userId } }))
}

export async function markDone(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = MarkCareDoneInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, contact } = parsed.data
  return save(inquiryId, () => markCareContactDone(createServiceClient(), inquiryId, { contact, actor: { kind: 'admin', id: userId } }))
}
