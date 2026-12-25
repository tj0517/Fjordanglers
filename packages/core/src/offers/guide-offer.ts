/**
 * The offer as the guide gets it (FA-M.24): what of the published fields reaches the guide app, and
 * whether we can tell the guide about it. SERVER-ONLY.
 *
 * The offer's own dates never reach a guide: the only dates are the ones we confirmed, and those come
 * from ../inquiries/guide-clients, which is also the only rule of who sees whom. offerForGuide() and
 * inquiriesWithOffer() do not know who is asking: call them only for clients that module returned.
 */
import { namesOf } from '@fa/db/auth/names'
import type { DbClient } from '@fa/db/db-client'
import type { TripDates } from '../inquiries/care'
import { clientForGuide } from '../inquiries/guide-clients'
import { OFFER_FIELD_LABELS, offerFieldText, type OfferFieldName } from './fields'
import { publishedOfferForInquiry, publishedOffersFor, type PublishedOffer } from './offer-reading'

/** In the order the guide reads them (tj 2026-12-25); 'dates' is left out on purpose. */
const GUIDE_FIELDS = [
  'plan', 'fishing_days', 'anglers', 'guides', 'area', 'fish_method', 'lodging', 'getting_there', 'included', 'not_included',
] as const satisfies readonly OfferFieldName[]

export interface GuideOfferLine { label: string; text: string }

function linesOf(offer: PublishedOffer | null | undefined): GuideOfferLine[] {
  const values = new Map(offer?.fields.map(f => [f.field, f.value]))
  return GUIDE_FIELDS.flatMap(field => {
    const value = values.get(field)
    return value == null || value.trim() === '' ? [] : [{ label: OFFER_FIELD_LABELS[field], text: offerFieldText(field, value) }]
  })
}

/** What the guide reads on the client's card; empty when there is nothing for the guide. */
export async function offerForGuide(client: DbClient, inquiryId: string): Promise<GuideOfferLine[]> {
  return linesOf(await publishedOfferForInquiry(client, inquiryId))
}

/** Which of these clients have something offerForGuide() would show; one query, and only yes or no leaves it. */
export async function inquiriesWithOffer(client: DbClient, inquiryIds: readonly string[]): Promise<ReadonlySet<string>> {
  const offers = await publishedOffersFor(client, inquiryIds)
  return new Set(inquiryIds.filter(id => linesOf(offers.get(id)).length > 0))
}

/** The client's card in the guide app. The site's public/sw.js opens exactly this shape, in lower case. */
export const guideClientPath = (inquiryId: string) => `/dashboard/clients/${inquiryId.toLowerCase()}`

// ─── Telling the guide ────────────────────────────────────────────────────────

/** Why the guide cannot be notified; the first that applies, in this order. */
export type OfferNoticeBlock = 'offer_not_confirmed' | 'client_not_visible' | 'no_account' | 'notifications_off'

export interface OfferNotice {
  blocked:      OfferNoticeBlock | null
  /** The guide assigned now. */
  guide:        { id: string; name: string } | null
  /** Which assignment of a guide this is; it grows with every change, also back to an earlier guide. */
  assignmentNo: number
  /** Confirmed by us; null for a voucher, and while the guide does not see the client. */
  dates:        TripDates | null
}

/**
 * Can the guide be told that the offer is ready? The button of the panel and the site's route, which
 * sends, both ask here. Throws when anything cannot be read: a failed read is not "notifications off".
 */
export async function readOfferNotice(client: DbClient, inquiryId: string): Promise<OfferNotice> {
  const [lines, inquiry] = await Promise.all([
    offerForGuide(client, inquiryId),
    client.from('inquiries').select('guide_assignment_no, guide:guides!inquiries_assigned_guide_id_fkey(id, full_name, user_id)').eq('id', inquiryId).maybeSingle(),
  ])
  if (inquiry.error != null) throw new Error(`offer notice: ${inquiry.error.message}`)
  const guide = inquiry.data?.guide ?? null
  const seen = guide == null ? null : await clientForGuide(guide.id, inquiryId)
  const blocked = async (): Promise<OfferNoticeBlock | null> => {
    if (lines.length === 0) return 'offer_not_confirmed'
    if (guide == null || seen == null) return 'client_not_visible'
    if (guide.user_id == null) return 'no_account'
    return await hasNotificationsOn(client, guide.user_id) ? null : 'notifications_off'
  }
  return {
    blocked:      await blocked(),
    guide:        guide == null ? null : { id: guide.id, name: guide.full_name },
    assignmentNo: inquiry.data?.guide_assignment_no ?? 0,
    dates:        seen?.start != null && seen.end != null ? { start: seen.start, end: seen.end } : null,
  }
}

async function hasNotificationsOn(client: DbClient, userId: string): Promise<boolean> {
  const { data, error } = await client.from('guide_push_subscriptions').select('id').eq('user_id', userId).limit(1)
  if (error != null) throw new Error(`offer notice: ${error.message}`)
  return data.length > 0
}

/** The event of a notification that reached the guide; "Last notified" is read from it. */
export const OFFER_PUSH_EVENT = 'guide.offer_push_sent'

/** `by` is null for a deleted account. */
export interface LastOfferNotice { at: string; by: string | null }

/** When the guide assigned now was last notified, in this very assignment; null: not yet. */
export async function readLastOfferNotice(client: DbClient, inquiryId: string, { guide, assignmentNo }: OfferNotice): Promise<LastOfferNotice | null> {
  if (guide == null) return null
  const { data, error } = await client.from('inquiry_events').select('occurred_at, actor_id')
    .eq('inquiry_id', inquiryId).eq('type', OFFER_PUSH_EVENT).contains('payload', { guide_id: guide.id, assignment_no: assignmentNo })
    .order('occurred_at', { ascending: false }).limit(1).maybeSingle()
  if (error != null) throw new Error(`offer notice: ${error.message}`)
  if (data == null) return null
  const by = data.actor_id == null ? null : (await namesOf([data.actor_id]))[data.actor_id] ?? null
  return { at: data.occurred_at, by }
}
