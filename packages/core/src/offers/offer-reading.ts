/**
 * The fields read from a client's offer file, what a person did with them, and what the guide gets
 * (FA-A.36).
 *
 * SERVER-ONLY, guarded by the caller (requireStaff() in the panel), which passes the person as the actor.
 * Every write is one database function: the change and its event in one transaction
 * (20261224200000_fa_a36_offer_fields.sql), refused as stale when it is based on a file, a field or a set
 * of fields that is not the current one. AI only proposes: nothing here ticks or publishes by itself.
 */
import { z } from 'zod'
import { namesOf } from '@fa/db/auth/names'
import type { DbClient } from '@fa/db/db-client'
import type { EventActor } from '../events/emit'
import { call, CareError, personOf } from '../inquiries/care-write'
import { OFFER_FIELDS, OFFER_VALUE_MAX, parseOfferDates, type OfferFieldName, type OfferOption } from './fields'
import type { OfferFileReading } from './read-offer-file'

/** As in client_offer_read_start: a run this old has stopped without saying so. */
const GIVEN_UP_MS = 3 * 60_000

const OptionsSchema: z.ZodType<OfferOption[]> = z.array(z.object({
  value: z.string(), passages: z.array(z.object({ quote: z.string(), page: z.number().nullable() })),
}))
const PublishedFieldsSchema = z.array(z.object({ field: z.enum(OFFER_FIELDS), value: z.string() }))
type PublishedOfferField = z.infer<typeof PublishedFieldsSchema>[number]

export interface OfferFieldView {
  field:   OfferFieldName
  rev:     number
  /** Null: not in the file, or several options and none picked. */
  value:   string | null
  options: OfferOption[]
  /** Which option a person picked, from 0. */
  picked:  number | null
  /** A person corrected or typed it; the name is null for a deleted account. */
  typed:   { by: string | null } | null
  ticked:  boolean
  /** The guide has something else, after "Confirm" of this very file. */
  changed: boolean
}

export interface OfferReadingView {
  state:     'reading' | 'done' | 'failed' | 'no_text'
  rev:       number
  /** In the order they are shown; empty when the reading never started. */
  fields:    OfferFieldView[]
  /** What the guide has now; `thisFile` is false when it came from an earlier version of the file. */
  published: { at: string; thisFile: boolean } | null
  /** The client's confirmed dates, to compare with. */
  confirmed: { start: string; end: string } | null
}

/** The fields of the inquiry's file `fileId`, its current one. */
export async function readOfferReading(client: DbClient, inquiryId: string, fileId: string): Promise<OfferReadingView> {
  return (await readReading(client, inquiryId, fileId)).view
}

/** The same for whichever file is current now, with its id; null when there is none (FA-A.43). */
export async function readCurrentOfferReading(client: DbClient, inquiryId: string): Promise<{ fileId: string; view: OfferReadingView } | null> {
  const { fileId, view } = await readReading(client, inquiryId, null)
  return fileId == null ? null : { fileId, view }
}

async function readReading(client: DbClient, inquiryId: string, wanted: string | null): Promise<{ fileId: string | null; view: OfferReadingView }> {
  const files = client.from('client_offer_files').select(`
    id, reading:client_offer_readings(state, started_at, rev),
    fields:client_offer_fields(field, options, picked, value, typed_at, typed_by, ticked_at, rev)
  `)
  const asking = (wanted == null ? files.eq('inquiry_id', inquiryId).is('retired_at', null) : files.eq('id', wanted)).maybeSingle().then(found => found)
  const [file, people, publication, care] = await Promise.all([
    asking,
    asking.then(({ data }) => namesOf([...new Set((data?.fields ?? []).map(r => r.typed_by).filter(id => id != null))])),
    client.from('client_offer_publications').select('file_id, fields, published_at').eq('inquiry_id', inquiryId).is('ended_at', null).maybeSingle(),
    client.from('inquiry_care').select('trip_start, trip_end').eq('inquiry_id', inquiryId).maybeSingle(),
  ])
  for (const { error } of [file, publication, care]) if (error != null) throw new Error(`offer fields: ${error.message}`)

  const fileId = file.data?.id ?? wanted
  const published = publication.data
  const guideHas = published?.file_id === fileId
    ? new Map(PublishedFieldsSchema.parse(published.fields).map(f => [f.field, f.value]))
    : null
  const byName = new Map(file.data?.fields.map(r => [r.field, r]))
  const fields = OFFER_FIELDS.flatMap((field): OfferFieldView[] => {
    const row = byName.get(field)
    if (row == null) return []
    const forGuide = row.ticked_at == null ? undefined : row.value ?? undefined
    return [{
      field, rev: row.rev, value: row.value, options: OptionsSchema.parse(row.options), picked: row.picked,
      typed:   row.typed_at == null ? null : { by: row.typed_by == null ? null : people[row.typed_by] ?? null },
      ticked:  row.ticked_at != null,
      changed: guideHas != null && guideHas.get(field) !== forGuide,
    }]
  })

  const stored = file.data?.reading ?? null
  const givenUp = stored?.state === 'reading' && Date.now() - Date.parse(stored.started_at) > GIVEN_UP_MS
  const view: OfferReadingView = {
    state:     stored == null || givenUp ? 'failed' : stored.state as OfferReadingView['state'],
    rev:       stored?.rev ?? 0,
    fields,
    published: published == null ? null : { at: published.published_at, thisFile: published.file_id === fileId },
    confirmed: care.data?.trip_start != null && care.data.trip_end != null ? { start: care.data.trip_start, end: care.data.trip_end } : null,
  }
  return { fileId, view }
}

export interface OfferFileRef { inquiryId: string; fileId: string }

/** Starts a reading, or refuses when one is on or done. Returns the run to finish. */
export async function startOfferReading(client: DbClient, { inquiryId, fileId, actor }: OfferFileRef & { actor: EventActor }): Promise<string> {
  const person = personOf(actor)
  let attempt: string | null = null
  await call(async () => {
    const answer = await client.rpc('client_offer_read_start', { p_inquiry_id: inquiryId, p_actor: person, p_file_id: fileId })
    attempt = answer.data
    return answer
  })
  if (attempt == null) throw new Error('offer reading: no run')
  return attempt
}

/**
 * The rest of a run: `read` asks the site, the outcome is recorded; whatever goes wrong ends it as failed.
 * A file replaced or removed meanwhile, or a run taken over, records nothing. Never throws: it runs after
 * the answer to the person.
 */
export async function finishOfferReading(client: DbClient, run: OfferFileRef & { attempt: string }, read: () => Promise<OfferFileReading>): Promise<void> {
  const record = (result: OfferFileReading | null) => call(() => client.rpc('client_offer_read_finish', {
    p_inquiry_id: run.inquiryId, p_file_id: run.fileId, p_attempt: run.attempt,
    p_state:      result?.state ?? 'failed',
    p_fields:     { ...result?.fields },
    p_model:         result?.model ?? undefined,
    p_input_tokens:  result?.model == null ? undefined : result.usage.inputTokens,
    p_output_tokens: result?.model == null ? undefined : result.usage.outputTokens,
  }))
  // Names of errors only: a message could hold what the file says.
  const failed = (what: string) => (error: unknown) => {
    if (error instanceof CareError && error.stale) return
    console.error(`[offer-reading] ${what}:`, error instanceof Error ? error.name : 'unknown error')
  }
  try {
    await record(await read())
  } catch (error) {
    failed('the file was not read')(error)
    if (error instanceof CareError && error.stale) return
    await record(null).catch(failed('the failure was not recorded'))
  }
}

export interface FieldRef extends OfferFileRef { field: OfferFieldName; rev: number; actor: EventActor }

const fieldArgs = ({ inquiryId, fileId, field, rev, actor }: FieldRef) =>
  ({ p_inquiry_id: inquiryId, p_actor: personOf(actor), p_file_id: fileId, p_field: field, p_rev: rev })

/** A person corrects a value or types one. The tick stays as it was. */
export async function typeOfferField(client: DbClient, { value, ...ref }: FieldRef & { value: string }): Promise<void> {
  const typed = value.trim()
  if (typed === '') throw new CareError('The field needs a value.')
  if (typed.length > OFFER_VALUE_MAX) throw new CareError(`A field can hold at most ${OFFER_VALUE_MAX} characters.`)
  if (ref.field === 'dates' && parseOfferDates(typed) == null) throw new CareError('Both dates are needed, the first one first.')
  await call(() => client.rpc('client_offer_field_type', { ...fieldArgs(ref), p_value: typed }))
}

/** A person picks one of the options in the file, from 0. */
export async function pickOfferOption(client: DbClient, { option, ...ref }: FieldRef & { option: number }): Promise<void> {
  await call(() => client.rpc('client_offer_field_pick', { ...fieldArgs(ref), p_option: option }))
}

/** A person checked the value, or takes that back. */
export async function tickOfferField(client: DbClient, { on, ...ref }: FieldRef & { on: boolean }): Promise<void> {
  await call(() => client.rpc('client_offer_field_tick', { ...fieldArgs(ref), p_on: on }))
}

/** "Confirm": the ticked fields of this version become what the guide has. `rev`: the fields as the person saw them. */
export async function publishOffer(client: DbClient, { inquiryId, fileId, rev, actor }: OfferFileRef & { rev: number; actor: EventActor }): Promise<void> {
  const person = personOf(actor)
  await call(() => client.rpc('client_offer_publish', { p_inquiry_id: inquiryId, p_actor: person, p_file_id: fileId, p_rev: rev }))
}

export interface PublishedOffer { publishedAt: string; fields: PublishedOfferField[] }

/**
 * What a guide may see of the client's offer: the fields as they were confirmed, and nothing else, never
 * the file. Null when the marker is off, the file was removed or nothing was confirmed.
 *
 * It does not know who is asking: the caller first makes sure that this guide sees this client at all
 * (./../inquiries/guide-clients.ts).
 */
export async function publishedOfferForInquiry(client: DbClient, inquiryId: string): Promise<PublishedOffer | null> {
  return (await publishedOffersFor(client, [inquiryId])).get(inquiryId) ?? null
}

/** The same for several inquiries, in one query; an inquiry without a published offer is not in the map. */
export async function publishedOffersFor(client: DbClient, inquiryIds: readonly string[]): Promise<Map<string, PublishedOffer>> {
  if (inquiryIds.length === 0) return new Map()
  const { data, error } = await client.from('client_offer_publications')
    .select('inquiry_id, fields, published_at, inquiry:inquiries!inner(has_custom_offer)')
    .in('inquiry_id', inquiryIds).is('ended_at', null).eq('inquiry.has_custom_offer', true)
  if (error != null) throw new Error(`published offer: ${error.message}`)
  return new Map(data.map(row => [row.inquiry_id, { publishedAt: row.published_at, fields: PublishedFieldsSchema.parse(row.fields) }]))
}
