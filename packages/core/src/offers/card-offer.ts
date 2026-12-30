/**
 * The offer of the inquiry card (FA-A.26): read it, draft it from the conversation, save a person's
 * change, create its deposit link.
 *
 * SERVER-ONLY, guarded by the caller (requireStaff() in the panel, the shared secret on the site), which
 * passes the person as the actor. Amounts never come from the AI. A draft and an edit compute them here,
 * from the price list or from the guide's price a person typed (./price.ts). When the payment link is
 * created a person may set them by hand (FA-A.46): they are checked here, and stay through a later edit
 * that changes nothing the price depends on. The database checks every save again (offer_card_save). An
 * inquiry has one current offer.
 */
import { z } from 'zod'
import type Stripe from 'stripe'
import type { DbClient } from '@fa/db/db-client'
import { createServiceClient } from '@fa/db/server'
import { readThread } from '../inquiries/ai-pass'
import { claudeAsk, readOffer, type AskModel, type OfferCandidate } from '../ai/read-offer'
import { emitEvent, type EventActor } from '../events/emit'
import { isDepositCurrency } from '../inquiries/deposit'
import { parseIsoDateStrict, warsawToday } from '../inquiries/dates'
import { getInquiryExperience, type ExperienceRef } from '../inquiries/experience-lookup'
import { readFunnelFacts, type FunnelDeps } from '../inquiries/funnel-facts'
import { ALLOWED_TRANSITIONS, canonicalStatus, isInquiryStatus, type InquiryStatus } from '../inquiries/state'
import type { GuidePriceSplit } from '@fa/db/shared/guides/price'
import { createDepositLink, deactivateDepositLink, type CreateDepositLinkResult } from '../stripe/deposit-link'
import { checkProductDetails, DEFAULT_PRODUCT_DESCRIPTION, linkProductFromEvents, type ProductDetails } from '../stripe/product-details'
import { amountsProblem, OfferPriceError, offerAmounts, parseAmount, priceFromList, type PriceBasis, type UsableEntry } from './price'
import { tripDatesText } from './text'

// ─── Shapes ───────────────────────────────────────────────────────────────────

const id = z.uuid()
const date = z.iso.date().nullable()

/** What the AI read, matched to records; travels from the site to the panel. */
export const OfferFactsSchema = z.object({
  guideId:  id.nullable(),
  entryId:  id.nullable(),
  anglers:  z.number().int().min(1).max(99).nullable(),
  days:     z.number().int().min(1).max(60).nullable(),
  dateFrom: date,
  dateTo:   date,
})
export type OfferFacts = z.infer<typeof OfferFactsSchema>

/**
 * What a person sends to save the offer. No amount except a typed guide price or a changed client price.
 * An edit that changes neither these nor the guide, the item, the anglers or the days keeps the amounts
 * set by hand; `typedPrice` with an empty text says the typed price stays.
 */
export const SaveOfferInput = z.object({
  inquiryId:       id,
  /** The current offer the person saw; null = none. */
  expectedOfferId: id.nullable(),
  /** A new draft that replaces the current offer, or a change of the current one. */
  isNew:           z.boolean(),
  guideId:         id,
  /** An entry of the guide's price list, or null with `typedPrice`. */
  entryId:         id.nullable(),
  /** The guide's price for the whole trip, when the price list has none: text as typed ("3300", "3 300.50"). */
  typedPrice:      z.object({ text: z.string().max(40), currency: z.string().max(3), label: z.string().max(200) }).nullable(),
  anglers:         z.number().int().min(1).max(99),
  days:            z.number().int().min(1).max(60),
  dateFrom:        date,
  dateTo:          date,
  /** A client price a person typed instead of the computed one: text. Null = the computed one. */
  clientPrice:     z.string().max(40).nullable(),
})
export type SaveOfferInput = z.infer<typeof SaveOfferInput>

const amount = z.number().int().min(-1_000_000_000).max(1_000_000_000)
/** What a person confirmed before the link is created (FA-A.46). Checked for sense in createCardLink(). */
export const LinkTerms = z.strictObject({
  /** `CardOffer.stamp` of the offer they saw. */
  seen:         z.string().max(400),
  guideCents:   amount,
  depositCents: amount,
  clientCents:  amount,
  name:         z.string().max(2000),
  description:  z.string().max(2000),
})
export type LinkTerms = z.infer<typeof LinkTerms>
export const CreateLinkInput = z.strictObject({ inquiryId: id, offerId: id, terms: LinkTerms })
export const DraftOfferInput = z.object({ inquiryId: id, expectedOfferId: id.nullable() })

export class OfferError extends Error {
  /** `stale`: the inquiry or its offer changed since the person saw it. */
  constructor(message: string, readonly stale = false) {
    super(message)
    this.name = 'OfferError'
  }
}

export interface OfferDeps {
  /** Units of `currency` for 1 EUR on a day, or null. */
  fetchEurRateOn: (date: string, currency: string) => Promise<number | null>
  /** Switches the inquiry's active link off in Stripe, or throws. The panel asks the site. */
  switchOffLink:  (linkId: string) => Promise<void>
  funnel:         FunnelDeps
}

// ─── Reading ──────────────────────────────────────────────────────────────────

interface CardOffer {
  id:           string
  status:       string
  guideId:      string | null
  guideName:    string | null
  entryId:      string | null
  /** Days the price-list entry covers; null for a typed price. */
  entryDays:    number | null
  label:        string
  days:         number | null
  anglers:      number | null
  dateFrom:     string | null
  dateTo:       string | null
  currency:     string
  clientCents:  number
  /** Null on an offer made in the old panel. */
  guideCents:   number | null
  depositCents: number | null
  location:     string | null
  /** Changes with anything of the offer the payment link depends on; sent back to say which state was seen. */
  stamp:        string
}

interface OfferChoice {
  guides:  { id: string; name: string }[]
  /** Confirmed entries; prices are not sent to the screen, only which numbers of anglers have one. */
  entries: { id: string; guideId: string; name: string; days: number; currency: string; area: string | null; anglers: number[]; validFrom: string | null; validTo: string | null }[]
}

/** The amounts of the saved offer differ from what its price-list item gives now, so an edit keeps them. */
interface KeptAmounts {
  /** Null: the price list no longer has the offer's item for this trip. */
  listed: { clientCents: number; guideCents: number; currency: string } | null
}

export interface CardOfferView {
  offer:      CardOffer | null
  /** Null when an edit computes the amounts again and gets the same ones, or the price was typed. */
  kept:       KeptAmounts | null
  linkUrl:    string | null
  /** True when the link on the inquiry was made for this offer's deposit. */
  linkFresh:  boolean
  readOnly:   boolean
  /** Why Create Link is not available, or null. */
  linkBlock:  string | null
  /** What the client reads on the payment page: the active link's text, else the one a new link starts from. */
  linkText:   ProductDetails
  choices:    OfferChoice
}

const LIVE = ['draft', 'presented', 'accepted']
const AFTER_PAYMENT = new Set(['paid', 'completed'])

/** The inquiry's one current offer with the option that counts: the accepted one, else the first. */
export async function currentOffer(svc: DbClient, inquiryId: string) {
  const { data, error } = await svc.from('offers')
    .select('id, status, guide_id, location, offer_options(id, label, price_cents, currency, party_size, date_from, date_to, guide_price_cents, deposit_cents, trip_days, price_entry_id, is_accepted, created_at, entry:guide_price_entries(days))')
    .eq('inquiry_id', inquiryId).in('status', LIVE)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle()
  if (error != null) throw new Error(`offer: ${error.message}`)
  if (data == null) return null
  const option = [...data.offer_options].sort((a, b) => Number(b.is_accepted) - Number(a.is_accepted) || a.created_at.localeCompare(b.created_at))[0]
  return option == null ? null : { offer: data, option }
}

type CurrentOffer = NonNullable<Awaited<ReturnType<typeof currentOffer>>>

const stampOf = ({ offer, option: o }: CurrentOffer) =>
  [offer.guide_id, o.price_entry_id, o.party_size, o.trip_days, o.date_from, o.date_to, o.currency.trim(), o.price_cents, o.guide_price_cents].join('|')

/** The trip's name and days; without a trip page, the country (tj, 2026-12-30). */
async function newLinkText(ref: ExperienceRef, current: CurrentOffer | null): Promise<ProductDetails> {
  const trip = (await getInquiryExperience(ref))?.name.trim()
  const country = current?.offer.location
  const dates = current == null ? null : tripDatesText(current.option.date_from, current.option.date_to)
  return {
    name:        [trip || `Guided fishing trip${country == null ? '' : ` in ${country}`}`, dates].filter(part => part != null).join(' — '),
    description: DEFAULT_PRODUCT_DESCRIPTION,
  }
}

/** The text the active link was made with or changed to; null when the log does not say. */
async function activeLinkText(svc: DbClient, inquiryId: string, linkId: string | null): Promise<ProductDetails | null> {
  if (linkId == null) return null
  const { data, error } = await svc.from('inquiry_events').select('type, payload').eq('inquiry_id', inquiryId)
    .in('type', ['payment.link_sent', 'payment.link_details_updated']).order('occurred_at').order('id')
  if (error != null) throw new Error(`link events: ${error.message}`)
  return linkProductFromEvents(data, linkId).details
}

/** Why the link cannot be created from this phase, or null. */
function linkBlockOf(status: string, depositPaid: boolean): string | null {
  const phase = canonicalStatus(status)
  if (depositPaid || AFTER_PAYMENT.has(phase)) return 'The deposit is paid.'
  if (phase === 'postponed') return 'The inquiry is postponed. Restore it before creating a link.'
  if (pathToAwaitingPayment(phase) == null) return `No payment link from ${phase}.`
  return null
}

/**
 * The phases from `from` to awaiting_payment along moves that are allowed, shortest first (FA-A.26).
 * Only through the loop: never through postponed, lost or cancelled. Null when there is no way.
 */
function pathToAwaitingPayment(from: string): InquiryStatus[] | null {
  const start = canonicalStatus(from)
  if (!isInquiryStatus(start)) return null
  if (start === 'awaiting_payment') return []
  const through = new Set<InquiryStatus>(['qualifying', 'waiting_guide', 'offer_presented'])
  const queue: InquiryStatus[][] = [[start]]
  const seen = new Set<InquiryStatus>([start])
  while (queue.length > 0) {
    const path = queue.shift() ?? []
    const last = path[path.length - 1]
    if (last !== start && !through.has(last)) continue
    // From postponed the table has only lost and cancelled; the way back is data of the row.
    if (last === 'postponed') continue
    for (const next of ALLOWED_TRANSITIONS[last]) {
      if (next === 'awaiting_payment') return [...path.slice(1), next]
      if (seen.has(next) || !through.has(next)) continue
      seen.add(next)
      queue.push([...path, next])
    }
  }
  return null
}

async function readChoices(svc: DbClient): Promise<OfferChoice> {
  const [guides, entries, areas] = await Promise.all([
    svc.from('guides').select('id, full_name').order('full_name'),
    svc.from('guide_price_entries').select('id, guide_id, name, days, currency, area_id, valid_from, valid_to, guide_price_entry_prices(anglers)')
      .eq('state', 'confirmed').order('name'),
    svc.from('guide_areas').select('id, name'),
  ])
  if (guides.error != null || entries.error != null || areas.error != null) {
    throw new Error(`offer choices: ${(guides.error ?? entries.error ?? areas.error)?.message}`)
  }
  const areaName = new Map(areas.data.map(a => [a.id, a.name]))
  return {
    guides:  guides.data.map(g => ({ id: g.id, name: g.full_name })),
    entries: entries.data.map(e => ({
      id: e.id, guideId: e.guide_id, name: e.name, days: e.days, currency: e.currency.trim(),
      area: e.area_id == null ? null : areaName.get(e.area_id) ?? null,
      anglers: e.guide_price_entry_prices.map(p => p.anglers).sort((a, b) => a - b),
      validFrom: e.valid_from, validTo: e.valid_to,
    })),
  }
}

/** Null: there is no such inquiry. Throws when anything cannot be read. */
export async function readCardOffer(inquiryId: string, svc: DbClient = createServiceClient()): Promise<CardOfferView | null> {
  const { data: inquiry, error } = await svc.from('inquiries')
    .select('status, deposit_paid_at, deposit_amount_cents, deposit_currency, deposit_payment_link_id, deposit_payment_link_url, trip_id, experience_page_id')
    .eq('id', inquiryId).maybeSingle()
  if (error != null) throw new Error(`inquiry: ${error.message}`)
  if (inquiry == null) return null
  const reading = currentOffer(svc, inquiryId)
  const [current, choices, kept, linkText] = await Promise.all([
    reading, readChoices(svc),
    reading.then(async now => now?.offer.guide_id == null || now.option.price_entry_id == null ? null
      : keptAmounts(now.option, await readEntries(svc, now.offer.guide_id))),
    activeLinkText(svc, inquiryId, inquiry.deposit_payment_link_id).then(async active => active ?? newLinkText(inquiry, await reading)),
  ])
  const depositPaid = inquiry.deposit_paid_at != null
  const phase = canonicalStatus(inquiry.status)
  const offer: CardOffer | null = current == null ? null : {
    id:           current.offer.id,
    status:       current.offer.status,
    guideId:      current.offer.guide_id,
    guideName:    choices.guides.find(g => g.id === current.offer.guide_id)?.name ?? null,
    entryId:      current.option.price_entry_id,
    entryDays:    current.option.entry?.days ?? null,
    label:        current.option.label,
    days:         current.option.trip_days,
    anglers:      current.option.party_size,
    dateFrom:     current.option.date_from,
    dateTo:       current.option.date_to,
    currency:     current.option.currency.trim().toUpperCase(),
    clientCents:  current.option.price_cents,
    guideCents:   current.option.guide_price_cents,
    depositCents: current.option.deposit_cents,
    location:     current.offer.location,
    stamp:        stampOf(current),
  }
  const linkFresh = offer?.depositCents != null && inquiry.deposit_payment_link_url != null
    && inquiry.deposit_amount_cents === offer.depositCents && inquiry.deposit_currency?.trim() === offer.currency
  return {
    offer,
    kept,
    linkUrl:   inquiry.deposit_payment_link_url,
    linkFresh,
    readOnly:  depositPaid || AFTER_PAYMENT.has(phase) || phase === 'cancelled',
    linkBlock: offer?.depositCents == null ? 'Draft the offer first.' : linkBlockOf(inquiry.status, depositPaid),
    linkText,
    choices,
  }
}

// ─── Drafting: what the AI read ───────────────────────────────────────────────

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1

/**
 * Reads the thread with the AI and matches its answer to records (the site runs this: it holds the
 * key). A guide that is not one of the candidates, an item not of that guide, an impossible number or
 * date: empty. The AI's answer has no amount, and any it adds is dropped by the schema.
 */
export async function readOfferFacts(svc: DbClient, inquiryId: string, ask: AskModel): Promise<OfferFacts> {
  const [{ entries: thread, facts }, inquiryRead, requestsRead] = await Promise.all([
    readThread(svc, inquiryId),
    svc.from('inquiries').select('assigned_guide_id').eq('id', inquiryId).single(),
    svc.from('guide_requests').select('guide_id').eq('inquiry_id', inquiryId),
  ])
  if (inquiryRead.error != null || requestsRead.error != null) throw new Error('inquiry not read')
  const assigned = inquiryRead.data.assigned_guide_id
  const { data: priced, error: pricedError } = await svc.from('guide_price_entries').select('guide_id').eq('state', 'confirmed').limit(500)
  if (pricedError != null) throw new Error('price list not read')
  const guideIds = [...new Set([
    ...(assigned != null ? [assigned] : []),
    ...requestsRead.data.map(r => r.guide_id).filter((g): g is string => g != null),
    ...priced.map(p => p.guide_id),
  ])].slice(0, 40)

  const choices = await readChoices(svc)
  const candidates: OfferCandidate[] = []
  const guideRefs = new Map<string, string>()
  const itemRefs = new Map<string, { id: string; guideId: string }>()
  for (const [g, guideId] of guideIds.entries()) {
    const guide = choices.guides.find(x => x.id === guideId)
    if (guide == null) continue
    const ref = `guide${g + 1}`
    guideRefs.set(ref, guideId)
    candidates.push({
      ref, name: guide.name, assigned: guideId === assigned,
      items: choices.entries.filter(e => e.guideId === guideId).map(e => {
        const itemRef = `item${itemRefs.size + 1}`
        itemRefs.set(itemRef, { id: e.id, guideId })
        return { ref: itemRef, name: e.name, days: e.days, area: e.area, anglers: e.anglers, validFrom: e.validFrom, validTo: e.validTo }
      }),
    })
  }

  const answer = await readOffer({ today: warsawToday(), facts, thread, candidates }, ask)
  const guideId = answer.guide != null ? guideRefs.get(answer.guide) ?? null : null
  const item = answer.item != null ? itemRefs.get(answer.item) ?? null : null
  const okDate = (d: string | null) => (d != null && parseIsoDateStrict(d) ? d : null)
  let dateFrom = okDate(answer.date_from)
  let dateTo = okDate(answer.date_to)
  if (dateFrom != null && dateTo != null && dateTo < dateFrom) { dateFrom = null; dateTo = null }
  const inRange = (n: number | null, max: number) => (n != null && Number.isInteger(n) && n >= 1 && n <= max ? n : null)
  return {
    guideId,
    entryId:  item != null && item.guideId === guideId ? item.id : null,
    anglers:  inRange(answer.anglers, 99),
    days:     inRange(answer.days, 60) ?? (dateFrom != null && dateTo != null ? inRange(days(dateFrom, dateTo), 60) : null),
    dateFrom,
    dateTo,
  }
}

export { claudeAsk }

export type DraftResult =
  | { kind: 'saved'; offerId: string }
  /** Something is unknown, or there is no confirmed price: the form opens with what is known. */
  | { kind: 'open'; facts: OfferFacts; message: string }

/** Saves the draft when everything is known and priced; otherwise hands it to a person. Nothing is guessed. */
export async function draftCardOffer(
  svc: DbClient,
  inquiryId: string,
  facts: OfferFacts,
  opts: { expectedOfferId: string | null; actor: EventActor },
  deps: OfferDeps,
): Promise<DraftResult> {
  const { guideId, entryId, anglers, days: tripDays, dateFrom, dateTo } = facts
  const missing = [
    guideId == null && 'the guide', entryId == null && 'the price-list item', anglers == null && 'the number of anglers', tripDays == null && 'the days',
  ].filter((m): m is string => m !== false)
  if (guideId == null || anglers == null || tripDays == null || entryId == null) {
    return { kind: 'open', facts, message: `Not clear from the conversation: ${missing.join(', ')}. Choose below.` }
  }
  const entries = await readEntries(svc, guideId)
  if (priceFromList(entries, entryId, { anglers, days: tripDays, date: dateFrom }) == null) {
    return { kind: 'open', facts, message: NO_PRICE }
  }
  const offerId = await saveCardOffer(svc, {
    inquiryId, expectedOfferId: opts.expectedOfferId, isNew: true, guideId, entryId, typedPrice: null,
    anglers, days: tripDays, dateFrom, dateTo, clientPrice: null,
  }, opts.actor, deps)
  return { kind: 'saved', offerId }
}

export const NO_PRICE = 'No confirmed price in the guide\'s price list for this trip (item, number of anglers and date). Enter the guide\'s price for the whole trip.'

// ─── Saving ───────────────────────────────────────────────────────────────────

type ListEntry = UsableEntry & { correctsId: string | null }

async function readEntries(svc: DbClient, guideId: string): Promise<ListEntry[]> {
  const { data, error } = await svc.from('guide_price_entries')
    .select('id, guide_id, name, area_id, currency, days, state, valid_from, valid_to, corrects_id, guide_price_entry_prices(anglers, price_cents)')
    .eq('guide_id', guideId)
  if (error != null) throw new Error(`price list: ${error.message}`)
  return data.map(e => ({
    id: e.id, guideId: e.guide_id, name: e.name, areaId: e.area_id, currency: e.currency.trim(), days: e.days, state: e.state,
    validFrom: e.valid_from, validTo: e.valid_to, correctsId: e.corrects_id,
    prices: e.guide_price_entry_prices.map(p => ({ anglers: p.anglers, priceCents: p.price_cents })),
  }))
}

const RPC_ERRORS: Record<string, (message: string) => OfferError> = {
  FA409: () => new OfferError('This offer changed in the meantime. The current state is shown.', true),
  FA412: () => new OfferError('The payment link must be switched off before the amount changes. Please try again.'),
  '55000': m => new OfferError(m.charAt(0).toUpperCase() + m.slice(1) + '.'),
  '22023': m => new OfferError(m.charAt(0).toUpperCase() + m.slice(1) + '.'),
}

const NEEDS_PERSON = 'A change needs the person who made it.'

interface Priced {
  currency:      string
  label:         string
  /** The entry that priced the trip: a whole-trip entry may stand in for the day entry chosen. */
  pricedEntryId: string | null
  amounts:       GuidePriceSplit
}

/** From the price list, or from the guide's price a person typed. */
function computePrice(input: SaveOfferInput, entries: readonly UsableEntry[], clientCents: number | null): Priced {
  const { entryId, anglers, days: tripDays, dateFrom } = input
  let basis: PriceBasis
  let priced: Omit<Priced, 'amounts'>
  if (entryId != null) {
    const found = priceFromList(entries, entryId, { anglers, days: tripDays, date: dateFrom })
    if (found == null) throw new OfferError(NO_PRICE)
    basis = { kind: 'entry', priceCents: found.priceCents, entryDays: found.entry.days }
    priced = { currency: found.entry.currency, label: found.entry.name, pricedEntryId: found.entry.id }
  } else {
    const typed = input.typedPrice
    const typedCents = typed == null ? null : parseAmount(typed.text)
    if (typed == null || typedCents == null || typedCents === 0) throw new OfferError('Enter the guide\'s price for the whole trip, like 3300 or 3300.50.')
    basis = { kind: 'typed', priceCents: typedCents }
    priced = { currency: typed.currency.trim().toUpperCase(), label: typed.label.trim() === '' ? 'Guide\'s price' : typed.label.trim(), pricedEntryId: null }
  }
  try {
    return { ...priced, amounts: offerAmounts(basis, tripDays, clientCents) }
  } catch (err) {
    if (err instanceof OfferPriceError || err instanceof RangeError) throw new OfferError(err.message)
    throw err
  }
}

type Listed = NonNullable<KeptAmounts['listed']>

/** What the entry gives now for the trip as it is saved; null when it has no usable price for it. */
function listedAmounts(option: CurrentOffer['option'], entries: readonly UsableEntry[], entryId: string): Listed | null {
  const { party_size: anglers, trip_days: tripDays } = option
  if (anglers == null || tripDays == null) return null
  const found = priceFromList(entries, entryId, { anglers, days: tripDays, date: option.date_from })
  if (found == null) return null
  const { clientCents, guideCents } = offerAmounts({ kind: 'entry', priceCents: found.priceCents, entryDays: found.entry.days }, tripDays)
  return { clientCents, guideCents, currency: found.entry.currency }
}

const sameAmounts = (listed: Listed, option: CurrentOffer['option']) =>
  listed.clientCents === option.price_cents && listed.guideCents === option.guide_price_cents

/** A correction in the price list is a new row that points at the old one: the row that stands for `entryId` now. */
function currentVersion(entries: readonly ListEntry[], entryId: string): string {
  const next = entries.find(e => e.correctsId === entryId && (e.state === 'confirmed' || e.state === 'superseded'))
  return next == null ? entryId : currentVersion(entries, next.id)
}

/** For the notice on the form (FA-A.46): null when the price list, corrections included, gives the saved amounts. */
function keptAmounts(option: CurrentOffer['option'], entries: readonly ListEntry[]): KeptAmounts | null {
  if (option.price_entry_id == null || option.guide_price_cents == null || option.deposit_cents == null) return null
  const listed = listedAmounts(option, entries, currentVersion(entries, option.price_entry_id))
  if (listed != null && sameAmounts(listed, option) && listed.currency === option.currency.trim()) return null
  return { listed }
}

/**
 * The present amounts, when an edit keeps them (FA-A.46): it changes nothing the price depends on, and they
 * were set by hand, so they are not what the price list gives. A typed price is kept with them. Null: compute.
 */
function keptPrice(current: CurrentOffer | null, input: SaveOfferInput, entries: readonly UsableEntry[], clientCents: number | null): Priced | null {
  if (current == null || input.isNew || current.offer.id !== input.expectedOfferId) return null
  const { offer, option } = current
  const { entryId, typedPrice, anglers, days: tripDays } = input
  const currency = option.currency.trim().toUpperCase()
  if (offer.guide_id !== input.guideId || option.price_entry_id !== entryId || option.party_size !== anglers || option.trip_days !== tripDays) return null
  if (option.guide_price_cents == null || option.deposit_cents == null) return null
  if (entryId == null && (typedPrice == null || typedPrice.text.trim() !== '' || typedPrice.currency.trim().toUpperCase() !== currency)) return null
  if (entryId != null) {
    const listed = listedAmounts(option, entries, entryId)
    if (listed != null && sameAmounts(listed, option)) return null
  }
  const clientNow = clientCents ?? option.price_cents
  const amounts = { guideCents: option.guide_price_cents, clientCents: clientNow, depositCents: clientNow - option.guide_price_cents }
  const problem = amountsProblem(amounts, currency)
  if (problem != null) throw new OfferError(problem)
  return { currency, label: option.label, pricedEntryId: option.price_entry_id, amounts }
}

/**
 * Decides the amounts on the server and saves the offer with the inquiry's deposit. Returns the offer id.
 * Throws OfferError with a message for a person.
 */
export async function saveCardOffer(svc: DbClient, input: SaveOfferInput, actor: EventActor, deps: OfferDeps): Promise<string> {
  if (actor.id == null) throw new OfferError(NEEDS_PERSON)
  const { inquiryId, guideId, entryId, anglers, days: tripDays, dateFrom, dateTo } = input
  if (dateFrom != null && dateTo != null && dateTo < dateFrom) throw new OfferError('The trip ends before it starts.')

  let clientCents: number | null = null
  if (input.clientPrice != null && input.clientPrice.trim() !== '') {
    clientCents = parseAmount(input.clientPrice)
    if (clientCents == null) throw new OfferError('Enter the client price like 1250 or 1250.50.')
  }
  const [entries, current] = await Promise.all([
    entryId == null ? [] : readEntries(svc, guideId),
    input.isNew ? null : currentOffer(svc, inquiryId),
  ])
  const priced = keptPrice(current, input, entries, clientCents) ?? computePrice(input, entries, clientCents)
  if (!isDepositCurrency(priced.currency)) throw new OfferError(`A deposit link works in EUR, USD, ISK and NZD, not in ${priced.currency || 'this currency'}.`)
  return storeOffer(svc, {
    inquiryId, expectedOfferId: input.expectedOfferId, isNew: input.isNew, guideId, anglers, days: tripDays, dateFrom, dateTo, ...priced,
  }, actor, deps)
}

/**
 * The one save of an offer with its amounts and the inquiry's deposit. When the deposit changes while a
 * link is active, the link is switched off first; if that fails, nothing is saved.
 */
async function storeOffer(
  svc: DbClient,
  offer: Priced & Pick<SaveOfferInput, 'inquiryId' | 'expectedOfferId' | 'isNew' | 'guideId' | 'anglers' | 'days' | 'dateFrom' | 'dateTo'>,
  actor: EventActor,
  deps: OfferDeps,
): Promise<string> {
  if (actor.id == null) throw new OfferError(NEEDS_PERSON)
  const { inquiryId, currency, amounts } = offer
  const rate = currency === 'EUR' ? 1 : await deps.fetchEurRateOn(warsawToday(), currency).catch(() => null)
  if (rate == null || !(rate > 0)) throw new OfferError(`No EUR/${currency} rate could be read, so nothing was saved. Please try again in a moment.`)

  const { data: inquiry, error: readError } = await svc.from('inquiries')
    .select('deposit_amount_cents, deposit_currency, deposit_payment_link_id').eq('id', inquiryId).maybeSingle()
  if (readError != null) throw new Error(`inquiry: ${readError.message}`)
  if (inquiry == null) throw new OfferError('This inquiry does not exist.')
  const location = (await readFunnelFacts(svc, inquiryId, deps.funnel)).location ?? null

  // The link of the old amount goes first; if it cannot, the offer, the deposit and the link stay.
  const linkId = inquiry.deposit_payment_link_id
  const amountChanges = inquiry.deposit_amount_cents !== amounts.depositCents || inquiry.deposit_currency?.trim() !== currency
  let switchedOff: string | null = null
  if (linkId != null && amountChanges) {
    try {
      await deps.switchOffLink(linkId)
    } catch (err) {
      console.error('[offers] the old link was not switched off:', err instanceof Error ? err.message : err)
      throw new OfferError('The old payment link could not be switched off, so nothing was saved. Please try again.')
    }
    switchedOff = linkId
  }

  const { data: offerId, error } = await svc.rpc('offer_card_save', {
    p_inquiry_id:        inquiryId,
    p_actor:             actor.id,
    p_expected_offer_id: offer.expectedOfferId ?? undefined,
    p_new:               offer.isNew,
    p_guide_id:          offer.guideId,
    p_location:          location ?? undefined,
    p_label:             offer.label,
    p_price_entry_id:    offer.pricedEntryId ?? undefined,
    p_trip_days:         offer.days,
    p_party_size:        offer.anglers,
    p_date_from:         offer.dateFrom ?? undefined,
    p_date_to:           offer.dateTo ?? undefined,
    p_currency:          currency,
    p_client_cents:      amounts.clientCents,
    p_guide_cents:       amounts.guideCents,
    p_eur_rate:          rate,
    p_link_switched_off: switchedOff ?? undefined,
  })
  if (error != null || offerId == null) {
    if (switchedOff != null) await takeOffDeadLink(svc, inquiryId, switchedOff, actor)
    const known = error?.code != null ? RPC_ERRORS[error.code] : undefined
    if (known != null) throw known(error?.message ?? '')
    console.error('[offers] the offer was not saved:', error?.code, error?.message)
    throw new OfferError('Not saved. Please try again.')
  }
  return offerId
}

/** A link was switched off but the new amount was not saved: the inquiry must not keep offering it. */
async function takeOffDeadLink(svc: DbClient, inquiryId: string, linkId: string, actor: EventActor): Promise<void> {
  const { data } = await svc.from('inquiries').update({ deposit_payment_link_id: null, deposit_payment_link_url: null })
    .eq('id', inquiryId).eq('deposit_payment_link_id', linkId).select('id').maybeSingle()
  if (data == null) return
  await emitEvent(svc, {
    inquiryId, type: 'payment.link_switched_off', actor, source: 'app', channel: 'app',
    payload: { link_id: linkId, reason: 'the new amount of the offer was not saved' },
  }).catch((err: unknown) => console.error('[offers] link_switched_off not recorded:', err instanceof Error ? err.message : err))
}

// ─── The link ─────────────────────────────────────────────────────────────────

export interface LinkDeps {
  stripe:  Stripe
  siteUrl: string
  funnel:  FunnelDeps
}

const CHANGED = 'This offer changed in the meantime. The current state is shown.'

/**
 * Creates the deposit link of the current offer, walks the phase to Awaiting payment and accepts the
 * offer. No message is drafted. `terms` are the amounts and the text a person confirmed (FA-A.46): amounts
 * that differ from the offer's are saved with it first, which switches off an active link of another
 * deposit; an active link of the same deposit keeps its address and gets the text. Without `terms` (the
 * panel before FA-A.46) the link is for the saved deposit, with the text a new link starts from.
 */
export async function createCardLink(
  svc: DbClient,
  input: { inquiryId: string; offerId: string; actor: EventActor; terms?: LinkTerms },
  deps: LinkDeps,
): Promise<CreateDepositLinkResult> {
  const { inquiryId, offerId, actor, terms } = input
  const { data: inquiry, error } = await svc.from('inquiries')
    .select('status, deposit_paid_at, deposit_amount_cents, deposit_currency, trip_id, experience_page_id').eq('id', inquiryId).maybeSingle()
  if (error != null) return { success: false, error: 'The inquiry could not be read.' }
  if (inquiry == null) return { success: false, error: 'This inquiry does not exist.' }
  const blocked = linkBlockOf(inquiry.status, inquiry.deposit_paid_at != null)
  if (blocked != null) return { success: false, error: blocked }

  const current = await currentOffer(svc, inquiryId)
  if (current == null || current.offer.id !== offerId || (terms != null && terms.seen !== stampOf(current))) return { success: false, error: CHANGED }
  const { offer, option } = current
  const currency = option.currency.trim().toUpperCase()
  if (option.deposit_cents == null) return { success: false, error: 'Draft the offer on this card first.' }
  if (!isDepositCurrency(currency)) return { success: false, error: `A deposit link works in EUR, USD, ISK and NZD, not in ${currency}.` }
  const path = pathToAwaitingPayment(inquiry.status)
  if (path == null) return { success: false, error: `No payment link from ${inquiry.status}.` }

  let product: ProductDetails
  let depositCents = option.deposit_cents
  let amountsSaved = false
  const depositFollows = inquiry.deposit_amount_cents === option.deposit_cents && inquiry.deposit_currency?.trim() === currency
  if (terms == null) {
    if (!depositFollows) return { success: false, error: 'The deposit on this inquiry is not the offer\'s. Save the offer again.' }
    product = await newLinkText(inquiry, current)
  } else {
    const problem = amountsProblem(terms, currency)
    if (problem != null) return { success: false, error: problem }
    const checked = checkProductDetails(terms)
    if (!checked.ok) return { success: false, error: checked.error }
    product = checked.details
    if (!depositFollows || terms.clientCents !== option.price_cents || terms.guideCents !== option.guide_price_cents) {
      if (offer.guide_id == null || option.party_size == null || option.trip_days == null) return { success: false, error: 'Choose the guide, the anglers and the days in Edit first.' }
      const { guideCents, clientCents } = terms
      depositCents = terms.depositCents
      try {
        await storeOffer(svc, {
          inquiryId, expectedOfferId: offerId, isNew: false, guideId: offer.guide_id, anglers: option.party_size, days: option.trip_days,
          dateFrom: option.date_from, dateTo: option.date_to, currency, label: option.label, pricedEntryId: option.price_entry_id,
          amounts: { guideCents, clientCents, depositCents },
        }, actor, {
          fetchEurRateOn: deps.funnel.fetchEurRateOn ?? (async () => null), switchOffLink: linkId => deactivateDepositLink(deps.stripe, linkId), funnel: deps.funnel,
        })
      } catch (err) {
        if (err instanceof OfferError) return { success: false, error: err.message }
        throw err
      }
      amountsSaved = true
    }
  }

  const result = await createDepositLink(svc, {
    inquiryId, actor, phasePath: path, expectedDeposit: { amountCents: depositCents, currency }, product, updateText: terms != null,
  }, { stripe: deps.stripe, siteUrl: deps.siteUrl, funnel: deps.funnel })
  if (!result.success) return amountsSaved ? { ...result, error: `The amounts are saved, but there is no link: ${result.error}` } : result

  const { error: acceptError } = await svc.rpc('offer_card_accept', { p_inquiry_id: inquiryId, p_offer_id: offerId, p_actor: actor.id ?? '' })
  if (acceptError != null) {
    // The link stands and the phase follows it; only the offer's state is behind. Said, not hidden.
    console.error('[offers] the offer was not marked accepted:', acceptError.code, acceptError.message)
    return { ...result, draftError: 'The link is ready, but the offer could not be marked accepted. Reload the inquiry.' }
  }
  return result
}

