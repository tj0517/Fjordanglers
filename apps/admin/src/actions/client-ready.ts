'use server'

import { dataChanged } from '@/lib/data-changed'
import { requireStaff } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import { readGuideRequestChoices, type GuideRequestChoices } from '@fa/core/guide-requests/choices'
import { CareError } from '@fa/core/inquiries/care-write'
import { readClientReady, type ClientReady } from '@fa/core/inquiries/client-ready-read'
import { allowNoDates, assignGuide, setGuideAmount } from '@fa/core/inquiries/client-ready-write'
import { AllowNoDatesInput, ChooseGuideInput, GuideAmountInput, InquiryIdSchema } from '@fa/core/inquiries/screen-input'
import type { SaveResult } from '@/lib/save-result'

// "Guide sees this client" (FA-A.34), on the card and on the list. Each action: who is calling, then the
// shape of the input, then one @fa/core function with that person's id. Arguments are `unknown`: anyone
// can post anything to a server action. The dates are saved by confirmDates (./care).

const BAD_INPUT: SaveResult = { ok: false, reason: 'refused', message: 'Not saved: this value is not valid.' }

async function save(inquiryId: string, write: () => Promise<void>): Promise<SaveResult> {
  let result: SaveResult = { ok: true }
  try {
    await write()
  } catch (error) {
    if (error instanceof CareError) result = { ok: false, reason: error.stale ? 'stale' : 'refused', message: error.message }
    else {
      console.error('[admin/client-ready] save failed:', error instanceof Error ? error.message : 'unknown error')
      result = { ok: false, reason: 'refused', message: 'Not saved. Please try again.' }
    }
  }
  await dataChanged('/inquiries')
  await dataChanged(`/inquiries/${inquiryId}`)
  await dataChanged('/care')
  return result
}

type ClientReadyForms = { ready: ClientReady; choices: GuideRequestChoices }

/** What the forms on a row of the list start from; read only when one is opened. Null: could not be read. */
export async function openClientReady(input: unknown): Promise<ClientReadyForms | null> {
  await requireStaff()
  const id = InquiryIdSchema.safeParse(input)
  if (!id.success) return null
  try {
    const [ready, choices] = await Promise.all([readClientReady(id.data), readGuideRequestChoices(createServiceClient(), id.data)])
    return ready == null || choices == null ? null : { ready, choices }
  } catch (error) {
    console.error('[admin/client-ready] could not be read:', error instanceof Error ? error.message : 'unknown error')
    return null
  }
}

export async function chooseGuide(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = ChooseGuideInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, guideId, assignmentNo } = parsed.data
  return save(inquiryId, () => assignGuide(createServiceClient(), inquiryId, { guideId, assignmentNo, actor: { kind: 'admin', id: userId } }))
}

export async function allowWithoutDates(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = AllowNoDatesInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId } = parsed.data
  return save(inquiryId, () => allowNoDates(createServiceClient(), inquiryId, { actor: { kind: 'admin', id: userId } }))
}

export async function saveGuideAmount(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = GuideAmountInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, assignmentNo, ...form } = parsed.data
  return save(inquiryId, () => setGuideAmount(createServiceClient(), inquiryId, { form, assignmentNo, actor: { kind: 'admin', id: userId } }))
}
