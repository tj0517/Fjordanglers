'use server'

import { revalidatePath } from 'next/cache'
import { requireStaff } from '@fa/db/auth/guards'
import { GuideFactError } from '@fa/db/guides/facts-shared'
import { addGuideField } from '@fa/db/guides/fields'
import { decideGuideField, decidePriceEntry } from '@fa/db/guides/overview'
import { addPriceEntry } from '@fa/db/guides/price-list'
import { fieldValueFromText } from '@fa/db/shared/guides/field-text'
import { readPriceForm } from '@fa/db/shared/guides/price-form'
import { AddFieldInput, AddPriceInput, DecideFieldInput, DecidePriceInput } from '@fa/db/shared/guides/screen-input'
import { STALE, type SaveResult } from '@/lib/save-result'

// Each action: who is calling, then the shape of the input, then one @fa/db function with that
// person's id. Arguments are `unknown` because anyone can post anything to a server action.

const MESSAGES: Record<GuideFactError['code'], string> = {
  not_found:       'This is not here any more. The current state is shown.',
  already_decided: STALE,
  clash:           'There is already a confirmed price for the same thing on the same days.',
  invalid:         'Not saved: this value is not valid.',
  failed:          'Not saved. Please try again.',
}

const refused = (message: string): SaveResult => ({ ok: false, reason: 'refused', message })
const BAD_INPUT = refused(MESSAGES.invalid)

/** Runs the write, turns its refusal into a message, and refreshes the card and the list either way. */
async function save(guideId: string, write: () => Promise<unknown>): Promise<SaveResult> {
  let result: SaveResult = { ok: true }
  try {
    await write()
  } catch (error) {
    const code = error instanceof GuideFactError ? error.code : 'failed'
    if (code === 'failed') console.error('[admin/guides] save failed:', error instanceof Error ? error.message : error)
    const stale = code === 'not_found' || code === 'already_decided'
    result = { ok: false, reason: code === 'clash' ? 'clash' : stale ? 'stale' : 'refused', message: MESSAGES[code] }
  }
  revalidatePath('/guides')
  revalidatePath(`/guides/${guideId}`)
  return result
}

export async function addField(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = AddFieldInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { guideId, key, text } = parsed.data

  const value = fieldValueFromText(key, text)
  if (!value.ok) return refused(value.message)
  return save(guideId, () => addGuideField({ guideId, key, value: value.value, actorId: userId }))
}

export async function decideField(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = DecideFieldInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { guideId, key, valueId, decision } = parsed.data

  if (decision.kind !== 'correct') return save(guideId, () => decideGuideField({ guideId, valueId, decision, actorId: userId }))
  const value = fieldValueFromText(key, decision.text)
  if (!value.ok) return refused(value.message)
  return save(guideId, () => decideGuideField({ guideId, valueId, decision: { kind: 'correct', value: value.value }, actorId: userId }))
}

export async function addPrice(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = AddPriceInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { guideId, form, answer } = parsed.data

  const read = readPriceForm(form)
  if (!read.ok) return refused(read.message)
  return save(guideId, () => addPriceEntry({ guideId, entry: { ...read.entry, areaId: null }, answer, actorId: userId }))
}

export async function decidePrice(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = DecidePriceInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { guideId, entryId, decision } = parsed.data

  if (decision.kind !== 'correct') return save(guideId, () => decidePriceEntry({ guideId, entryId, decision, actorId: userId }))
  const read = readPriceForm(decision.form)
  if (!read.ok) return refused(read.message)
  const { entry } = read
  return save(guideId, () => decidePriceEntry({
    guideId, entryId, decision: { kind: 'correct', entry, answer: decision.answer }, actorId: userId,
  }))
}
