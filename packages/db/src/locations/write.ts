/**
 * What a person or the AI changes about locations (FA-A.17).
 *
 * SERVER-ONLY and guarded by the caller, like ../guides/fields: `requireStaff()` first, and the id it
 * returns goes in as `actorId`. Each write is one database function, which changes the rows and writes
 * their `audit_log` rows in the same transaction. Errors are the guides' (`GuideFactError`).
 */
import { GuideFactError, factError, type FieldDecision } from '../guides/facts-shared'
import { createServiceClient } from '../server'
import type { FactValue } from '../shared/facts/field'
import { checkLocationValue, isLocationFieldKey, type LocationFieldKey } from '../shared/locations/fields'

type Answer<T> = { data: T; error: { code: string; message: string } | null }
function written<T>({ data, error }: Answer<T>): T {
  if (error != null) throw factError(error)
  return data
}

/** `countryId` null = a country, otherwise a place under it. Returns its id. */
export async function createLocation(input: { name: string; countryId: string | null; actorId: string }): Promise<string> {
  return written(await createServiceClient().rpc('location_create', {
    p_name: input.name, p_parent_id: input.countryId ?? undefined, p_actor: input.actorId,
  }) as Answer<string>)
}

/** Off the list, with its history. A country takes its places with it: `places` are the ones the person was told about. */
export async function hideLocation(input: { locationId: string; places: string[]; actorId: string }): Promise<void> {
  written(await createServiceClient().rpc('location_hide', { p_id: input.locationId, p_places: input.places, p_actor: input.actorId }))
}

/** The whole list, first choice first. `expected` is the list the person started from: another one by now is refused. */
export async function setLocationGuides(input: { locationId: string; guides: string[]; expected: string[]; actorId: string }): Promise<void> {
  written(await createServiceClient().rpc('location_guides_set', {
    p_location_id: input.locationId, p_guide_ids: input.guides, p_expected: input.expected, p_actor: input.actorId,
  }))
}

function checked(key: LocationFieldKey, value: unknown): FactValue {
  const result = checkLocationValue(key, value)
  if (!result.ok) throw new GuideFactError('invalid', result.error)
  return result.value
}

/**
 * Records a value read from a conversation, for a person to decide about. Null = nothing new: the value is
 * waiting or confirmed already, was decided about from this message, or this quote was read before.
 */
export async function proposeLocationField(input: {
  locationId: string; key: LocationFieldKey; value: unknown; source: { ref: string; quote: string }
}): Promise<string | null> {
  return written(await createServiceClient().rpc('location_field_propose', {
    p_location_id: input.locationId, p_field_key: input.key, p_value: checked(input.key, input.value),
    p_source_ref: input.source.ref, p_source_quote: input.source.quote,
  }) as Answer<string | null>)
}

/** A value typed by a person into a field without a confirmed one: confirmed at once. */
export async function addLocationField(input: { locationId: string; key: LocationFieldKey; value: unknown; actorId: string }): Promise<string> {
  return written(await createServiceClient().rpc('location_field_add', {
    p_location_id: input.locationId, p_field_key: input.key, p_value: checked(input.key, input.value), p_actor: input.actorId,
  }) as Answer<string>)
}

/** Refuses a value of another location than the one whose card is open. */
export async function decideLocationField(input: {
  locationId: string; valueId: string; decision: FieldDecision; actorId: string
}): Promise<void> {
  const { locationId, valueId, decision, actorId } = input
  const db = createServiceClient()
  const row = written(await db.from('location_field_values').select('location_id, field_key').eq('id', valueId).maybeSingle())
  if (row?.location_id !== locationId) throw new GuideFactError('not_found', `value ${valueId} is not of location ${locationId}`)
  if (!isLocationFieldKey(row.field_key)) throw new GuideFactError('invalid', `${row.field_key} is not a field of a location`)

  const target = { p_id: valueId, p_actor: actorId }
  if (decision.kind === 'confirm') written(await db.rpc('location_field_confirm', target))
  if (decision.kind === 'correct') written(await db.rpc('location_field_correct', { ...target, p_value: checked(row.field_key, decision.value) }))
  if (decision.kind === 'reject') written(await db.rpc('location_field_reject', target))
  if (decision.kind === 'withdraw') written(await db.rpc('location_field_withdraw', target))
}
