/**
 * A guide's price list ("Cennik", FA-A.10): propose, confirm, correct, reject, read an entry.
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
  /** Null = everywhere. Areas come with FA-A.12. */
  areaId:    z.uuid().nullable(),
  currency:  z.string().regex(/^[A-Z]{3}$/),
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

export type PriceEntryContent = z.infer<typeof PriceEntrySchema>

function contentArgs(entry: PriceEntryContent) {
  const result = PriceEntrySchema.safeParse(entry)
  if (!result.success) {
    throw new GuideFactError('invalid', result.error.issues.map(i => [i.path.join('.'), i.message].filter(Boolean).join(': ')).join('; '))
  }
  const { name, areaId, currency, validFrom, validTo, prices } = result.data
  return {
    p_name:       name,
    p_area_id:    areaId ?? undefined,
    p_currency:   currency,
    p_valid_from: validFrom ?? undefined,
    p_valid_to:   validTo ?? undefined,
    p_prices:     Object.fromEntries(prices.map(p => [String(p.anglers), p.priceCents])),
  }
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

export async function confirmPriceEntry(entryId: string, actorId: string): Promise<string> {
  const { data, error } = await createServiceClient().rpc('guide_price_entry_confirm', { p_id: entryId, p_actor: actorId })
  if (error != null) throw factError(error)
  return data
}

/** Confirm with other content, starting from a proposal or a confirmed entry. Returns the confirmed entry's id. */
export async function correctPriceEntry(entryId: string, entry: PriceEntryContent, actorId: string): Promise<string> {
  const { data, error } = await createServiceClient().rpc('guide_price_entry_correct', {
    p_id: entryId, ...contentArgs(entry), p_actor: actorId,
  })
  if (error != null) throw factError(error)
  return data
}

export async function rejectPriceEntry(entryId: string, actorId: string): Promise<string> {
  const { data, error } = await createServiceClient().rpc('guide_price_entry_reject', { p_id: entryId, p_actor: actorId })
  if (error != null) throw factError(error)
  return data
}

export interface StoredPriceEntry extends FactRecord, PriceEntryContent {}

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
    validFrom: row.valid_from,
    validTo:   row.valid_to,
    prices:    row.guide_price_entry_prices
      .map(p => ({ anglers: p.anglers, priceCents: p.price_cents }))
      .sort((a, b) => a.anglers - b.anglers),
  }))
}
