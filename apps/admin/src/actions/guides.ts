'use server'

import { revalidatePath } from 'next/cache'
import { extractGuideFacts } from '@fa/core/guides/extract-facts'
import { readGuideConversation, type ConversationView } from '@fa/db/archive/guide-messages'
import { requireStaff } from '@fa/db/auth/guards'
import { addGuideArea, deleteGuideArea, renameGuideArea, reshapeGuideArea } from '@fa/db/guides/areas'
import { GuideFactError } from '@fa/db/guides/facts-shared'
import { addGuideField } from '@fa/db/guides/fields'
import { decideGuideField, decidePriceEntry } from '@fa/db/guides/overview'
import { addPriceEntry } from '@fa/db/guides/price-list'
import { readAreaName, readAreaShape } from '@fa/db/shared/guides/area'
import { fieldValueFromText } from '@fa/db/shared/guides/field-text'
import { readPriceForm } from '@fa/db/shared/guides/price-form'
import {
  AddAreaInput, AddFieldInput, AddPriceInput, DecideFieldInput, DecidePriceInput, DeleteAreaInput, ExtractFactsInput, RenameAreaInput,
  ReshapeAreaInput, SourceConversationInput,
} from '@fa/db/shared/guides/screen-input'
import { guideFactsDeps } from '@/lib/core-deps'
import { STALE, type SaveResult } from '@/lib/save-result'

// Each action: who is calling, then the shape of the input, then one @fa/db function with that
// person's id. Arguments are `unknown` because anyone can post anything to a server action.

const MESSAGES: Record<GuideFactError['code'], string> = {
  not_found:       'This is not here any more. The current state is shown.',
  already_decided: STALE,
  clash:           'There is already a confirmed price for the same thing on the same days.',
  name_taken:      'This guide already has an area with this name.',
  bad_shape:       'An outline crosses itself, or two shapes overlap. Correct the drawing and save again.',
  in_use:          'There are prices pinned to this area now. Choose what happens to them.',
  invalid:         'Not saved: this value is not valid.',
  failed:          'Not saved. Please try again.',
}

const refused = (message: string): SaveResult => ({ ok: false, reason: 'refused', message })
const BAD_INPUT = refused(MESSAGES.invalid)

/** Runs the write, turns its refusal into a message, and refreshes the card and the list either way. */
async function save(guideId: string, write: () => Promise<unknown>, messages = MESSAGES): Promise<SaveResult> {
  let result: SaveResult = { ok: true }
  try {
    await write()
  } catch (error) {
    const code = error instanceof GuideFactError ? error.code : 'failed'
    if (code === 'failed') console.error('[admin/guides] save failed:', error instanceof Error ? error.message : error)
    const stale = code === 'not_found' || code === 'already_decided' || code === 'in_use'
    result = { ok: false, reason: code === 'clash' ? 'clash' : stale ? 'stale' : 'refused', message: messages[code] }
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
  return save(guideId, () => addPriceEntry({ guideId, entry: read.entry, answer, actorId: userId }))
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

const AREA_CHANGED = 'Someone else changed or deleted this area first. The current state is shown.'
const AREA_MESSAGES = { ...MESSAGES, not_found: AREA_CHANGED, already_decided: AREA_CHANGED }

export async function addArea(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = AddAreaInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { guideId } = parsed.data

  const shape = readAreaShape(parsed.data.shape)
  if (!shape.ok) return refused(shape.message)
  const name = readAreaName(parsed.data.name)
  if (!name.ok) return refused(name.message)
  return save(guideId, () => addGuideArea({ guideId, name: name.value, shape: shape.value, actorId: userId }), AREA_MESSAGES)
}

export async function renameArea(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = RenameAreaInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { guideId, areaId, version } = parsed.data

  const name = readAreaName(parsed.data.name)
  if (!name.ok) return refused(name.message)
  return save(guideId, () => renameGuideArea({ guideId, areaId, version, name: name.value, actorId: userId }), AREA_MESSAGES)
}

export async function reshapeArea(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = ReshapeAreaInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { guideId, areaId, version } = parsed.data

  const shape = readAreaShape(parsed.data.shape)
  if (!shape.ok) return refused(shape.message)
  return save(guideId, () => reshapeGuideArea({ guideId, areaId, version, shape: shape.value, actorId: userId }), AREA_MESSAGES)
}

export async function deleteArea(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = DeleteAreaInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  return save(parsed.data.guideId, () => deleteGuideArea({ ...parsed.data, actorId: userId }), AREA_MESSAGES)
}

export type ExtractResult =
  | { ok: true; written: number; rejected: number; complete: boolean }
  | { ok: false; message: string }

/**
 * Reads the guide's conversations and proposes what they state (FA-A.15). One guide per call, so the
 * run for all guides is driven from the browser guide by guide and no request runs long. Nothing is
 * confirmed; the run is recorded whatever it finds.
 */
export async function extractFromConversations(input: unknown): Promise<ExtractResult> {
  const { userId } = await requireStaff()
  const parsed = ExtractFactsInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: MESSAGES.invalid }
  const { guideId } = parsed.data
  try {
    const run = await extractGuideFacts({ guideId, actorId: userId }, guideFactsDeps(guideId, userId))
    return { ok: true, written: run.proposalsWritten, rejected: run.quotesRejected, complete: run.status === 'done' }
  } catch (error) {
    console.error('[admin/guides] extraction failed:', error instanceof Error ? error.name : 'error')
    return { ok: false, message: 'The conversations could not be read. Please try again.' }
  } finally {
    revalidatePath('/guides')
    revalidatePath(`/guides/${guideId}`)
  }
}

/** The whole conversation behind a quoted message, read-only, for the side panel of the card. */
export async function readSourceConversation(input: unknown): Promise<ConversationView | null> {
  await requireStaff()
  const parsed = SourceConversationInput.safeParse(input)
  if (!parsed.success) return null
  return readGuideConversation(parsed.data.guideId, parsed.data.messageId)
}
