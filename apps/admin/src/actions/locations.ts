'use server'

import { extractLocationFacts } from '@fa/core/locations/extract-facts'
import type { ConversationView } from '@fa/db/archive/guide-messages'
import { requireStaff } from '@fa/db/auth/guards'
import { readLocationSource } from '@fa/db/locations/read'
import { addLocationField, createLocation, decideLocationField, hideLocation, setLocationGuides } from '@fa/db/locations/write'
import { factValueFromText } from '@fa/db/shared/facts/field'
import { LOCATION_FIELDS } from '@fa/db/shared/locations/fields'
import { readLocationName } from '@fa/db/shared/locations/naming'
import {
  AddLocationFieldInput, AddLocationInput, DecideLocationFieldInput, ExtractLocationInput, HideLocationInput, LocationSourceInput,
  SetLocationGuidesInput,
} from '@fa/db/shared/locations/screen-input'
import { locationFactsDeps } from '@/lib/core-deps'
import { FACT_MESSAGES, refused, saveFact, type FactMessages } from '@/lib/save-fact'
import type { SaveResult } from '@/lib/save-result'

// As in ./guides: who is calling, then the shape of the input, then one @fa/db function with that person's id.

const LIST = '/guides/locations'
const MESSAGES: FactMessages = { ...FACT_MESSAGES, name_taken: 'This location is already on the list.' }
const BAD_INPUT = refused(MESSAGES.invalid)

const save = (locationId: string, write: () => Promise<unknown>, messages = MESSAGES) =>
  saveFact(write, messages, [LIST, `${LIST}/${locationId}`])

export type AddLocationResult = { ok: true; locationId: string } | Extract<SaveResult, { ok: false }>

export async function addLocation(input: unknown): Promise<AddLocationResult> {
  const { userId } = await requireStaff()
  const parsed = AddLocationInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const place = parsed.data.kind === 'place' ? readLocationName(parsed.data.name) : null
  if (place?.ok === false) return refused(place.message)

  let locationId = ''
  const result = await saveFact(async () => {
    locationId = await createLocation({
      name: place?.value ?? parsed.data.name, countryId: parsed.data.kind === 'place' ? parsed.data.countryId : null, actorId: userId,
    })
  }, MESSAGES, [LIST])
  return result.ok ? { ok: true, locationId } : result
}

export async function hideLocationFromList(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = HideLocationInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { locationId } = parsed.data
  return save(locationId, () => hideLocation({ ...parsed.data, actorId: userId }), {
    ...MESSAGES, already_decided: 'The places of this country changed. Check the list and hide it again.',
  })
}

export async function saveLocationGuides(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = SetLocationGuidesInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { locationId } = parsed.data
  return save(locationId, () => setLocationGuides({ ...parsed.data, actorId: userId }), {
    ...MESSAGES, already_decided: 'Someone else changed the guides first. The current state is shown.',
  })
}

export async function addLocationValue(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = AddLocationFieldInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { locationId, key, text } = parsed.data

  const value = factValueFromText(key, LOCATION_FIELDS[key], text)
  if (!value.ok) return refused(value.message)
  return save(locationId, () => addLocationField({ locationId, key, value: value.value, actorId: userId }))
}

export async function decideLocationValue(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = DecideLocationFieldInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { locationId, key, valueId, decision } = parsed.data

  if (decision.kind !== 'correct') return save(locationId, () => decideLocationField({ locationId, valueId, decision, actorId: userId }))
  const value = factValueFromText(key, LOCATION_FIELDS[key], decision.text)
  if (!value.ok) return refused(value.message)
  return save(locationId, () => decideLocationField({ locationId, valueId, decision: { kind: 'correct', value: value.value }, actorId: userId }))
}

export type ExtractLocationResult = { ok: true; complete: boolean; note: string | null } | { ok: false; message: string }

/** Reads what guides wrote about this one location and proposes values; nothing is confirmed. The run is recorded whatever it finds. */
export async function extractForLocation(input: unknown): Promise<ExtractLocationResult> {
  const { userId } = await requireStaff()
  const parsed = ExtractLocationInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: MESSAGES.invalid }
  const { locationId } = parsed.data
  let result: ExtractLocationResult = { ok: false, message: 'The conversations could not be read. Please try again.' }
  await save(locationId, async () => {
    const run = await extractLocationFacts({ locationId, actorId: userId }, locationFactsDeps(locationId, userId))
    result = {
      ok: true, complete: run.status === 'done',
      note: run.messagesFound === 0 ? 'Nothing found: no guide names this location in the conversations.'
        : run.proposalsWritten === 0 ? 'Nothing new found in the conversations.' : null,
    }
  })
  return result
}

/** The whole conversation behind a message quoted on this location's card, read-only. */
export async function readLocationConversation(input: unknown): Promise<ConversationView | null> {
  await requireStaff()
  const parsed = LocationSourceInput.safeParse(input)
  if (!parsed.success) return null
  return readLocationSource(parsed.data.locationId, parsed.data.messageId)
}
