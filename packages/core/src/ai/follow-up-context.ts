/**
 * Reads what a follow-up is written from (FA-A.47): the client's offer, our last message and the
 * follow-ups before it. The guide's price is never selected here. SERVER-ONLY.
 */
import type { DbClient } from '@fa/db/db-client'
import { sentFollowUps, warsawDayOf, type FollowUpStep, type StandingFacts } from '../inquiries/follow-up'
import { OFFER_FIELD_LABELS, type OfferFieldName } from '../offers/fields'
import { tripDatesText } from '../offers/text'
import type { FollowUpContext, OfferForClient } from './follow-up-prompt'

export interface FollowUpRequest {
  step:  FollowUpStep
  facts: StandingFacts
}

/** What of the offer file may be told again. Not the guides, whose names wait for the payment. */
const FROM_FILE: readonly OfferFieldName[] = ['dates', 'fishing_days', 'anglers', 'plan', 'fish_method', 'included', 'not_included']

async function offerForClient(client: DbClient, inquiryId: string, { linkActive, sentOut }: StandingFacts): Promise<OfferForClient | null> {
  const [offers, file] = await Promise.all([
    client.from('offers')
      .select('status, updated_at, offer_options(price_cents, currency, party_size, date_from, date_to, trip_days, is_accepted, created_at)')
      .eq('inquiry_id', inquiryId).in('status', ['draft', 'presented', 'accepted'])
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle(),
    client.from('client_offer_files').select('created_at, fields:client_offer_fields(field, value)').eq('inquiry_id', inquiryId).is('retired_at', null).maybeSingle(),
  ])
  if (offers.error != null || file.error != null) throw new Error(`follow-up offer: ${(offers.error ?? file.error)?.message}`)

  // What we have only prepared, or changed since the last time an offer went out, the client has not seen. The
  // panel's offer keeps the status `draft` after it was sent; with a link they have its price before them.
  const sentSince = (at: string) => sentOut.some(s => s.kind === 'offer' && Date.parse(s.at) >= Date.parse(at))
  const row = offers.data
  const shown = row != null && (row.status !== 'draft' || linkActive || sentSince(row.updated_at)) ? row.offer_options : []
  const option = [...shown].sort((a, b) => Number(b.is_accepted) - Number(a.is_accepted) || a.created_at.localeCompare(b.created_at)).at(0)
  const fields = new Map(file.data != null && sentSince(file.data.created_at) ? file.data.fields.map(f => [f.field, f.value]) : [])
  const details = FROM_FILE.flatMap(field => {
    const text = fields.get(field)?.trim()
    return text ? [{ label: OFFER_FIELD_LABELS[field], text }] : []
  })
  if (option == null && details.length === 0) return null
  return {
    dates:   option == null ? null : tripDatesText(option.date_from, option.date_to),
    days:    option?.trip_days ?? null,
    anglers: option?.party_size ?? null,
    price:   option?.price_cents == null ? null : { cents: option.price_cents, currency: option.currency.trim() },
    details,
  }
}

const WITH_OFFER = ['offer_presented', 'awaiting_payment']

export async function readFollowUpContext(
  client: DbClient,
  inquiryId: string,
  { step, facts }: FollowUpRequest,
  { requestedDates, countryEntry }: Pick<FollowUpContext, 'requestedDates' | 'countryEntry'>,
): Promise<FollowUpContext> {
  const today = warsawDayOf(Date.now())
  const earlier = sentFollowUps(facts, today)
  // What they were reminded of: the follow-ups after it are told apart.
  const last = facts.withClient.find(m => m.direction === 'outbound' && !earlier.includes(m))
  const ids = [...new Set([last?.id, ...earlier.map(m => m.id)].filter(id => id != null))]
  const [offer, texts] = await Promise.all([
    offerForClient(client, inquiryId, facts),
    client.from('messages').select('id, body').in('id', ids),
  ])
  if (texts.error != null) throw new Error(`follow-up messages: ${texts.error.message}`)
  const bodies = new Map(texts.data.map(m => [m.id, m.body.trim()]))
  const silentSince = facts.withClient.at(0)?.at ?? facts.createdAt

  return {
    step, today, requestedDates, countryEntry, offer,
    daysSilent: Math.round((Date.parse(today) - Date.parse(warsawDayOf(silentSince))) / 86_400_000),
    lastSent:   last == null ? null : bodies.get(last.id) ?? null,
    earlier:    earlier.flatMap(m => bodies.get(m.id) ?? []),
    linkActive: facts.linkActive,
    offerSent:  offer != null || facts.sentOut.some(s => s.kind === 'offer') || WITH_OFFER.includes(facts.phase) || WITH_OFFER.includes(facts.lost?.from ?? ''),
  }
}
