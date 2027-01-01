'use server'

import { dataChanged } from '@/lib/data-changed'
import { requireStaff } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import { parsePrice } from '@fa/db/shared/guides/price-form'
import { HandoverError, markHandedOver } from '@fa/core/inquiries/handover'
import { HistoryError, recordPastPayment } from '@fa/core/inquiries/history'
import { markInquiryRead } from '@fa/core/inquiries/read-marks'
import { changeReturnDate as changeDate } from '@fa/core/inquiries/return-date'
import {
  ChangePhaseInput, ChangeReturnDateInput, HandOverInput, MarkReadInput, NoFollowUpInput, RecordDepositInput,
} from '@fa/core/inquiries/screen-input'
import { changePhaseByHand, TransitionError } from '@fa/core/inquiries/state'
import { skipLastFollowUp } from '@fa/core/inquiries/went-silent'
import { funnelDeps, pastPaymentDeps } from '@/lib/core-deps'
import type { SaveResult } from '@/lib/save-result'

// Each action: who is calling, then the shape of the input, then one @fa/core function with that
// person's id. Arguments are `unknown` because anyone can post anything to a server action.

const refused = (message: string): SaveResult => ({ ok: false, reason: 'refused', message })
const BAD_INPUT = refused('Not saved: this value is not valid.')
const STALE: SaveResult = { ok: false, reason: 'stale', message: 'This inquiry changed in the meantime. The current state is shown.' }

/** Runs the write, says why the engine refused, and refreshes the card and the list either way. */
async function save(inquiryId: string, write: () => Promise<unknown>): Promise<SaveResult> {
  let result: SaveResult = { ok: true }
  try {
    await write()
  } catch (error) {
    if ((error instanceof TransitionError || error instanceof HistoryError) && error.stale) result = STALE
    else if (error instanceof TransitionError || error instanceof HistoryError || error instanceof HandoverError) {
      // The engine names the inquiry by its id, which tells a person nothing.
      result = refused(error.message.replaceAll(` ${inquiryId}`, ''))
    } else {
      console.error('[admin/inquiries] save failed:', error instanceof Error ? error.message : error)
      result = refused('Not saved. Please try again.')
    }
  }
  await dataChanged('/inquiries')
  await dataChanged(`/inquiries/${inquiryId}`)
  return result
}

export async function changePhase(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = ChangePhaseInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, from, to, ...details } = parsed.data
  return save(inquiryId, () => changePhaseByHand(createServiceClient(), inquiryId, to, {
    ...details, expectedFrom: from, actor: { kind: 'admin', id: userId }, funnel: funnelDeps,
  }))
}

/** A deposit paid outside the link: the inquiry becomes Paid and its active link is switched off. */
export async function recordDeposit(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = RecordDepositInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, from, amount, currency, paidOn } = parsed.data
  const amountCents = parsePrice(amount)
  if (amountCents == null) return refused('Enter an amount like 700 or 700.50.')
  return save(inquiryId, () => recordPastPayment(createServiceClient(), inquiryId, {
    amountCents, currency, paidOn, finalStatus: 'paid', fromPhase: from, actor: { kind: 'admin', id: userId },
  }, pastPaymentDeps(inquiryId)))
}

export async function changeReturnDate(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = ChangeReturnDateInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, from, to } = parsed.data
  return save(inquiryId, () => changeDate(createServiceClient(), inquiryId, { from, to, actor: { kind: 'admin', id: userId } }))
}

export async function handOver(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = HandOverInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId } = parsed.data
  return save(inquiryId, () => markHandedOver(createServiceClient(), inquiryId, { actor: { kind: 'admin', id: userId }, channel: 'app' }))
}

/** "No follow-up": the last one, due today, will not be sent (FA-A.47). */
export async function noFollowUp(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = NoFollowUpInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId } = parsed.data
  return save(inquiryId, () => skipLastFollowUp(createServiceClient(), inquiryId, { kind: 'admin', id: userId }))
}

/** For the caller only. Called by the open card, never while a page is rendered: a prefetch renders too. */
export async function markRead(input: unknown): Promise<void> {
  const { userId } = await requireStaff()
  const parsed = MarkReadInput.safeParse(input)
  if (!parsed.success) return
  // Draws nothing anew: the card would be read a second time. The browser puts the dot out itself (read-marks.tsx).
  await markInquiryRead(userId, parsed.data.inquiryId, parsed.data.seenThrough)
}
