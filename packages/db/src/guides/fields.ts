/**
 * Guide fields in the database (FA-A.10): propose, add, confirm, correct, reject, withdraw, read.
 *
 * SERVER-ONLY (through ../server: the service client and next/headers), and the functions do not
 * check who is calling: every caller runs its guard first (`requireStaff()` in the new panel) and
 * passes the id it returns as `actorId`. Each write is one database
 * function, which changes the value and writes its `audit_log` row in the same transaction.
 */
import { createServiceClient } from '../server'
import {
  GUIDE_FIELD_KEYS, checkFieldValue, isGuideFieldKey, type GuideFieldKey, type GuideFieldValue,
} from '../shared/guides/fields'
import { GuideFactError, factError, factRecord, sourceArgs, type FactRecord, type FactSource } from './facts-shared'

function checked(key: GuideFieldKey, value: unknown): GuideFieldValue {
  const result = checkFieldValue(key, value)
  if (!result.ok) throw new GuideFactError('invalid', result.error)
  return result.value
}

/**
 * Whether this field of the guide has a value, in any state, read from this quote of this message
 * (tj, 2026-12-21). A model reads the same sentence differently from run to run: without this, another
 * reading of a quote already proposed, confirmed or rejected would be proposed again.
 */
export async function hasFieldValueFromQuote(guideId: string, fieldKey: string, source: { ref: string; quote: string }): Promise<boolean> {
  const { count, error } = await createServiceClient().from('guide_field_values')
    .select('id', { count: 'exact', head: true })
    .eq('guide_id', guideId).eq('field_key', fieldKey)
    .eq('source_kind', 'conversation').eq('source_ref', source.ref).eq('source_quote', source.quote)
  if (error != null) throw factError(error)
  return (count ?? 0) > 0
}

/**
 * Records a value for a person to decide about. Null = nothing new: the same value is already
 * waiting or confirmed, or was decided about before and this is the same source again.
 * `actorId` is null when no person is behind it (a script, the AI).
 */
export async function proposeGuideField(input: {
  guideId: string
  key:     GuideFieldKey
  value:   unknown
  source:  FactSource
  actorId: string | null
}): Promise<string | null> {
  const { data, error } = await createServiceClient().rpc('guide_field_propose', {
    p_guide_id:  input.guideId,
    p_field_key: input.key,
    p_value:     checked(input.key, input.value),
    ...sourceArgs(input.source),
    p_actor:     input.actorId ?? undefined,
  })
  if (error != null) throw factError(error)
  return data
}

/** A proposal becomes the field's confirmed value; the previous one stays as history. Other proposals keep waiting. */
export async function confirmGuideField(valueId: string, actorId: string): Promise<string> {
  const { data, error } = await createServiceClient().rpc('guide_field_confirm', { p_id: valueId, p_actor: actorId })
  if (error != null) throw factError(error)
  return data
}

/** Confirm with another value, starting from a proposal or from the confirmed value. Returns the confirmed row's id. */
export async function correctGuideField(valueId: string, value: unknown, actorId: string): Promise<string> {
  const db = createServiceClient()
  const { data: row, error: readError } = await db
    .from('guide_field_values').select('field_key').eq('id', valueId).maybeSingle()
  if (readError != null) throw factError(readError)
  if (row == null) throw new GuideFactError('not_found', `guide field value ${valueId} does not exist`)
  if (!isGuideFieldKey(row.field_key)) throw new GuideFactError('invalid', `${row.field_key} is not a guide field`)

  const { data, error } = await db.rpc('guide_field_correct', {
    p_id: valueId, p_value: checked(row.field_key, value), p_actor: actorId,
  })
  if (error != null) throw factError(error)
  return data
}

export async function rejectGuideField(valueId: string, actorId: string): Promise<string> {
  const { data, error } = await createServiceClient().rpc('guide_field_reject', { p_id: valueId, p_actor: actorId })
  if (error != null) throw factError(error)
  return data
}

/** A value typed by a person into a field without a confirmed one: confirmed at once (FA-A.11). */
export async function addGuideField(input: { guideId: string; key: GuideFieldKey; value: unknown; actorId: string }): Promise<string> {
  const { data, error } = await createServiceClient().rpc('guide_field_add', {
    p_guide_id: input.guideId, p_field_key: input.key, p_value: checked(input.key, input.value), p_actor: input.actorId,
  })
  if (error != null) throw factError(error)
  return data
}

/** A confirmed value is no longer true and the new one is not known: it becomes history (FA-A.11). */
export async function withdrawGuideField(valueId: string, actorId: string): Promise<string> {
  const { data, error } = await createServiceClient().rpc('guide_field_withdraw', { p_id: valueId, p_actor: actorId })
  if (error != null) throw factError(error)
  return data
}

interface StoredFieldValue extends FactRecord {
  value: GuideFieldValue
}

export interface GuideFieldState {
  confirmed: StoredFieldValue | null
  /** Waiting for a person, oldest first; more than one = they disagree. */
  proposed:  StoredFieldValue[]
  /** Superseded and rejected values, oldest first. */
  history:   StoredFieldValue[]
}

/** Every field of the catalog, known or not. */
export async function readGuideFields(guideId: string): Promise<Record<GuideFieldKey, GuideFieldState>> {
  const { data, error } = await createServiceClient()
    .from('guide_field_values').select('*').eq('guide_id', guideId).order('created_at').order('id')
  if (error != null) throw factError(error)

  const fields = Object.fromEntries(
    GUIDE_FIELD_KEYS.map((key): [GuideFieldKey, GuideFieldState] => [key, { confirmed: null, proposed: [], history: [] }]),
  ) as Record<GuideFieldKey, GuideFieldState>
  for (const row of data) {
    if (!isGuideFieldKey(row.field_key)) continue
    const stored = { ...factRecord(row), value: row.value as GuideFieldValue }
    const field = fields[row.field_key]
    if (stored.state === 'confirmed') field.confirmed = stored
    else if (stored.state === 'proposed') field.proposed.push(stored)
    else field.history.push(stored)
  }
  return fields
}
