/**
 * A guide's price list ("Cennik", FA-A.10): propose, add, confirm, correct, reject, withdraw, read an entry.
 *
 * Same contract as ./fields: server-only, the caller guards first and passes the id, each write is
 * one transaction with its `audit_log` rows. An entry is never edited in place: adding a number of
 * anglers or changing a price is `correctPriceEntry` with the whole entry as it should be.
 */
import { z } from 'zod'
import { createServiceClient } from '../server'
import { GuideFactError, factError, factRecord, sourceArgs, type FactRecord, type FactSource } from './facts-shared'

const day = z.iso.date().nullable()

const PriceEntrySchema = z.object({
  name:      z.string().trim().min(1),
  /** An area of the same guide (./areas); null = all areas. */
  areaId:    z.uuid().nullable(),
  currency:  z.string().regex(/^[A-Z]{3}$/),
  /** The days the price covers (FA-A.26): 1 = a day price, more = a price for a whole trip of that length. */
  days:      z.number().int().min(1).max(60).default(1),
  validFrom: day,
  validTo:   day,
  /** One price per number of anglers, for the whole group, in integer minor units. */
  prices:    z.array(z.object({
    anglers:    z.number().int().min(1),
    priceCents: z.number().int().min(1),
  })).min(1),
})
  .refine(e => new Set(e.prices.map(p => p.anglers)).size === e.prices.length, 'two prices for the same number of anglers')
  .refine(e => e.validFrom == null || e.validTo == null || e.validTo >= e.validFrom, 'the entry ends before it starts')

/** What a caller gives; without `days` the entry is a day price. */
export type PriceEntryContent = z.input<typeof PriceEntrySchema>

function contentArgs(entry: PriceEntryContent) {
  const result = PriceEntrySchema.safeParse(entry)
  if (!result.success) {
    throw new GuideFactError('invalid', result.error.issues.map(i => [i.path.join('.'), i.message].filter(Boolean).join(': ')).join('; '))
  }
  const { name, areaId, currency, days, validFrom, validTo, prices } = result.data
  return {
    p_name:       name,
    p_days:       days,
    p_area_id:    areaId ?? undefined,
    p_currency:   currency,
    p_valid_from: validFrom ?? undefined,
    p_valid_to:   validTo ?? undefined,
    p_prices:     Object.fromEntries(prices.map(p => [String(p.anglers), p.priceCents])),
  }
}

/**
 * Whether the guide has an entry, in any state, read from this quote of this message (FA-A.15). The
 * database's rule compares names, and a model names the same price differently from run to run: without
 * this a renamed copy would wait twice, or come back after it was rejected.
 */
export async function hasPriceEntryFromQuote(guideId: string, source: { ref: string; quote: string }): Promise<boolean> {
  const { count, error } = await createServiceClient().from('guide_price_entries')
    .select('id', { count: 'exact', head: true })
    .eq('guide_id', guideId).eq('source_kind', 'conversation').eq('source_ref', source.ref).eq('source_quote', source.quote)
  if (error != null) throw factError(error)
  return (count ?? 0) > 0
}

/** Null = the same entry is already known (the rule of `proposeGuideField`). */
export async function proposePriceEntry(input: {
  guideId: string
  entry:   PriceEntryContent
  source:  FactSource
  actorId: string | null
}): Promise<string | null> {
  const { data, error } = await createServiceClient().rpc('guide_price_entry_propose', {
    p_guide_id: input.guideId,
    ...contentArgs(input.entry),
    ...sourceArgs(input.source),
    p_actor:    input.actorId ?? undefined,
  })
  if (error != null) throw factError(error)
  return data
}

/**
 * The answer to a clash (tj, 2026-12-19): the confirmed entries that go to history, and those that
 * stay with other dates. Without it, or if two entries still cover the same day, the database refuses
 * with `clash` and nothing changes.
 */
export interface ClashAnswer {
  replace?: string[]
  redate?:  { id: string; validFrom: string | null; validTo: string | null }[]
}

const AnswerSchema = z.object({
  replace: z.array(z.uuid()).default([]),
  redate:  z.array(z.object({ id: z.uuid(), validFrom: day, validTo: day })).default([]),
})

export function clashArgs(answer: ClashAnswer | undefined) {
  const parsed = AnswerSchema.safeParse(answer ?? {})
  if (!parsed.success) throw new GuideFactError('invalid', 'the answer to the clash is not valid')
  return {
    p_replace: parsed.data.replace,
    p_redate:  parsed.data.redate.map(r => ({ id: r.id, valid_from: r.validFrom, valid_to: r.validTo })),
  }
}

/** One transaction. No `entryId` = a new entry; no `entry` = confirm it as it is. Returns the confirmed entry's id. */
async function save(input: {
  guideId: string
  entryId: string | null
  entry:   PriceEntryContent | null
  actorId: string
  answer?: ClashAnswer
}): Promise<string> {
  const { data, error } = await createServiceClient().rpc('guide_price_entry_save', {
    p_guide_id: input.guideId,
    p_actor:    input.actorId,
    p_id:       input.entryId ?? undefined,
    ...(input.entry == null ? {} : contentArgs(input.entry)),
    ...clashArgs(input.answer),
  })
  if (error != null) throw factError(error)
  return data
}

/** Typed in by a person, so confirmed at once. */
export async function addPriceEntry(input: { guideId: string; entry: PriceEntryContent; actorId: string; answer?: ClashAnswer }): Promise<string> {
  return save({ ...input, entryId: null })
}

export async function confirmPriceEntry(input: { guideId: string; entryId: string; actorId: string; answer?: ClashAnswer }): Promise<string> {
  return save({ ...input, entry: null })
}

/** Confirm with other content, starting from a proposal or a confirmed entry. Returns the confirmed entry's id. */
export async function correctPriceEntry(input: {
  guideId: string; entryId: string; entry: PriceEntryContent; actorId: string; answer?: ClashAnswer
}): Promise<string> {
  return save(input)
}

/** A confirmed entry is no longer true and the new price is not known: it becomes history. */
export async function withdrawPriceEntry(entryId: string, actorId: string): Promise<string> {
  const { data, error } = await createServiceClient().rpc('guide_price_entry_withdraw', { p_id: entryId, p_actor: actorId })
  if (error != null) throw factError(error)
  return data
}

export async function rejectPriceEntry(entryId: string, actorId: string): Promise<string> {
  const { data, error } = await createServiceClient().rpc('guide_price_entry_reject', { p_id: entryId, p_actor: actorId })
  if (error != null) throw factError(error)
  return data
}

export interface StoredPriceEntry extends FactRecord, z.output<typeof PriceEntrySchema> {}

/** All entries of a guide in every state, oldest first; prices by number of anglers. */
export async function readPriceList(guideId: string): Promise<StoredPriceEntry[]> {
  const { data, error } = await createServiceClient()
    .from('guide_price_entries').select('*, guide_price_entry_prices(anglers, price_cents)')
    .eq('guide_id', guideId).order('created_at').order('id')
  if (error != null) throw factError(error)
  return data.map(row => ({
    ...factRecord(row),
    name:      row.name,
    areaId:    row.area_id,
    currency:  row.currency,
    days:      row.days,
    validFrom: row.valid_from,
    validTo:   row.valid_to,
    prices:    row.guide_price_entry_prices
      .map(p => ({ anglers: p.anglers, priceCents: p.price_cents }))
      .sort((a, b) => a.anglers - b.anglers),
  }))
}
