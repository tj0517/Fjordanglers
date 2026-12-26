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
import { readGuideNotice, type GuideNotice, type GuideNoticeBlock } from '../inquiries/guide-notice'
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

/** Why the guide cannot be told about the offer; the first that applies, in this order. */
export type OfferNoticeBlock = 'offer_not_confirmed' | GuideNoticeBlock
export type OfferNotice = GuideNotice<OfferNoticeBlock>

/**
 * Can the guide be told that the offer is ready? The button of the panel and the site's route, which
 * sends, both ask here. Throws when anything cannot be read: a failed read is not "notifications off".
 */
export async function readOfferNotice(client: DbClient, inquiryId: string): Promise<OfferNotice> {
  const [lines, notice] = await Promise.all([offerForGuide(client, inquiryId), readGuideNotice(client, inquiryId)])
  return { ...notice, blocked: lines.length === 0 ? 'offer_not_confirmed' : notice.blocked }
}

/** The event of a notification that reached the guide; "Last notified" is read from it. */
export const OFFER_PUSH_EVENT = 'guide.offer_push_sent'

/** `by` is null for a deleted account. */
export interface LastOfferNotice { at: string; by: string | null }

/**
 * When the guide assigned now was last notified, in this very assignment; null: not yet. `notice` may
 * still be on its way: the newest notification of this inquiry is that one, or there is none.
 */
export async function readLastOfferNotice(client: DbClient, inquiryId: string, notice: OfferNotice | PromiseLike<OfferNotice>): Promise<LastOfferNotice | null> {
  const newest = client.from('inquiry_events').select('occurred_at, actor_id, guide_id:payload->>guide_id, assignment_no:payload->assignment_no')
    .eq('inquiry_id', inquiryId).eq('type', OFFER_PUSH_EVENT)
    .order('occurred_at', { ascending: false }).limit(1).maybeSingle().then(found => found)
  const [{ data, error }, names, { guide, assignmentNo }] = await Promise.all([
    newest,
    newest.then(found => namesOf([found.data?.actor_id].filter(id => id != null))),
    notice,
  ])
  if (error != null) throw new Error(`offer notice: ${error.message}`)
  if (data == null || data.guide_id !== guide?.id || data.assignment_no !== assignmentNo) return null
  return { at: data.occurred_at, by: names[data.actor_id ?? ''] ?? null }
}
