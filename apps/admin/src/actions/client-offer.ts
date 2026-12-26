'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { z } from 'zod'
import { requireStaff } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import { CareError } from '@fa/core/inquiries/care-write'
import {
  finishOfferUpload, markClientOffer, offerFileUrl, prepareOfferUpload, withdrawOfferFile, type OfferUpload,
} from '@fa/core/offers/client-offer'
import { OFFER_FIELDS } from '@fa/core/offers/fields'
import {
  finishOfferReading, pickOfferOption, publishOffer, startOfferReading, tickOfferField, typeOfferField, type OfferFileRef,
} from '@fa/core/offers/offer-reading'
import { notifyGuideFromSite, readOfferFileOnSite } from '@/lib/core-deps'
import { NOT_NOTIFIED } from '@/lib/offer-notice'
import type { OpenFileResult } from '@/lib/use-open-file'
import type { SaveResult } from '@/lib/save-result'

// The client's own offer (FA-A.35): its marker and its file. Each action: who is calling, then the shape
// of the input, then one @fa/core function with that person's id. Arguments are `unknown`: anyone can
// post anything to a server action. The file itself goes from the browser straight to storage.
//
// Its fields (FA-A.36) are read by the site after the answer to the person, so closing the page does not
// stop the reading; the card asks for the result while it waits.

const inquiryId = z.uuid()
const MarkInput = z.object({ inquiryId, on: z.boolean() })
const PrepareInput = z.object({ inquiryId, name: z.string().min(1).max(300), size: z.number() })
const FinishInput = z.object({ inquiryId, path: z.string().max(300), expectedFileId: z.uuid().nullable() })
const FileInput = z.object({ inquiryId, fileId: z.uuid() })
const NotifyInput = z.object({ inquiryId })
const rev = z.number().int().min(0)
const FieldInput = FileInput.extend({ field: z.enum(OFFER_FIELDS), rev })
const TypeInput = FieldInput.extend({ value: z.string().max(10_000) })
const PickInput = FieldInput.extend({ option: z.number().int().min(0) })
const TickInput = FieldInput.extend({ on: z.boolean() })
const ConfirmInput = FileInput.extend({ rev })

const NOT_VALID = 'Not saved: this value is not valid.'
const NOT_SAVED = 'Not saved. Please try again.'

function refusal(error: unknown): Extract<SaveResult, { ok: false }> {
  if (error instanceof CareError) return { ok: false, reason: error.stale ? 'stale' : 'refused', message: error.message }
  console.error('[admin/client-offer] failed:', error instanceof Error ? error.message : 'unknown error')
  return { ok: false, reason: 'refused', message: NOT_SAVED }
}

async function save(id: string, write: () => Promise<void>): Promise<SaveResult> {
  let result: SaveResult = { ok: true }
  try {
    await write()
  } catch (error) {
    result = refusal(error)
  }
  revalidatePath(`/inquiries/${id}`)
  return result
}

export async function setClientOffer(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = MarkInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  const { inquiryId: id, on } = parsed.data
  return save(id, () => markClientOffer(createServiceClient(), id, { on, actor: { kind: 'admin', id: userId } }))
}

/** Step 1 of an upload: a signed URL for one new object. */
export async function prepareOfferFile(input: unknown): Promise<({ ok: true } & OfferUpload) | { ok: false; message: string }> {
  await requireStaff()
  const parsed = PrepareInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: NOT_VALID }
  const { inquiryId: id, name, size } = parsed.data
  try {
    return { ok: true, ...await prepareOfferUpload(createServiceClient(), { inquiryId: id, fileName: name, size }) }
  } catch (error) {
    return refusal(error)
  }
}

/** Step 2: what arrived is checked and becomes the current file. */
export async function finishOfferFile(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = FinishInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  const { inquiryId: id, path, expectedFileId } = parsed.data
  return save(id, async () => {
    const fileId = await finishOfferUpload(createServiceClient(), { inquiryId: id, path, expectedFileId, actor: { kind: 'admin', id: userId } })
    if (fileId == null) return
    // The file is in either way; without a reading the card offers "Try again".
    await startReading({ inquiryId: id, fileId }, userId).catch((error: unknown) => {
      console.error('[admin/client-offer] the reading did not start:', error instanceof Error ? error.name : 'unknown error')
    })
  })
}

async function startReading(file: OfferFileRef, userId: string): Promise<void> {
  const client = createServiceClient()
  const attempt = await startOfferReading(client, { ...file, actor: { kind: 'admin', id: userId } })
  after(() => finishOfferReading(client, { ...file, attempt }, () => readOfferFileOnSite(file.inquiryId, file.fileId, userId)))
}

/** "Try again" after a reading that failed. */
export async function readOfferAgain(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = FileInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  return save(parsed.data.inquiryId, () => startReading(parsed.data, userId))
}

export async function saveOfferField(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = TypeInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  return save(parsed.data.inquiryId, () => typeOfferField(createServiceClient(), { ...parsed.data, actor: { kind: 'admin', id: userId } }))
}

export async function pickOfferFieldOption(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = PickInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  return save(parsed.data.inquiryId, () => pickOfferOption(createServiceClient(), { ...parsed.data, actor: { kind: 'admin', id: userId } }))
}

export async function setOfferFieldTick(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = TickInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  return save(parsed.data.inquiryId, () => tickOfferField(createServiceClient(), { ...parsed.data, actor: { kind: 'admin', id: userId } }))
}

/** "Confirm": the ticked fields become what the guide has. */
export async function confirmOffer(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = ConfirmInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  return save(parsed.data.inquiryId, () => publishOffer(createServiceClient(), { ...parsed.data, actor: { kind: 'admin', id: userId } }))
}

/** "Notify guide" (FA-M.24): one push to the guide, now. Every refusal and failure reads the same; the card then shows the reason. */
export async function notifyGuideOfOffer(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = NotifyInput.safeParse(input)
  if (!parsed.success) return NOT_NOTIFIED
  const { inquiryId: id } = parsed.data
  let result: SaveResult = { ok: true }
  try {
    await notifyGuideFromSite(id, userId)
  } catch (error) {
    console.error(`[admin/client-offer] inquiry ${id}: the guide was not notified:`, error instanceof Error ? error.message : 'unknown error')
    result = NOT_NOTIFIED
  }
  revalidatePath(`/inquiries/${id}`)
  return result
}

export async function removeOfferFile(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = FileInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: NOT_VALID }
  const { inquiryId: id, fileId } = parsed.data
  return save(id, () => withdrawOfferFile(createServiceClient(), id, { fileId, actor: { kind: 'admin', id: userId } }))
}

/** A short-lived link to one version of the file, current or previous. */
export async function openOfferFile(input: unknown): Promise<OpenFileResult> {
  await requireStaff()
  const parsed = FileInput.safeParse(input)
  const url = !parsed.success ? null : await offerFileUrl(createServiceClient(), parsed.data).catch((error: unknown) => {
    console.error('[admin/client-offer] link failed:', error instanceof Error ? error.message : 'unknown error')
    return null
  })
  return url == null ? { ok: false, message: 'This file could not be opened. Please try again.' } : { ok: true, url }
}
