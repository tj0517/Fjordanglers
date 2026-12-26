/**
 * Can the guide of a client be notified, and about which trip (FA-M.24, FA-A.38). The panel shows the
 * reason, and the site, which sends, asks here again. SERVER-ONLY.
 */
import type { DbClient } from '@fa/db/db-client'
import type { TripDates } from './care'
import { clientOfItsGuide } from './guide-clients'

/** Why the guide cannot be notified; the first that applies, in this order. */
export type GuideNoticeBlock = 'client_not_visible' | 'no_account' | 'notifications_off'

export interface GuideNotice<Block = GuideNoticeBlock> {
  blocked:      Block | null
  /** The guide assigned now. */
  guide:        { id: string; name: string } | null
  /** Which assignment of a guide this is; it grows with every change, also back to an earlier guide. */
  assignmentNo: number
  /** Confirmed by us; null for a voucher, and while the guide does not see the client. */
  dates:        TripDates | null
}

/** The event of a notification about new trip dates that reached the guide. */
export const DATES_PUSH_EVENT = 'guide.dates_push_sent'

/** Throws when anything cannot be read: a failed read is not "notifications off". */
export async function readGuideNotice(client: DbClient, inquiryId: string): Promise<GuideNotice> {
  const asking = client.from('inquiries')
    .select('guide_assignment_no, guide:guides!inquiries_assigned_guide_id_fkey(id, full_name, user_id)').eq('id', inquiryId).maybeSingle()
    .then(found => found)
  const [{ data, error }, its, notificationsOn] = await Promise.all([
    asking,
    clientOfItsGuide(inquiryId),
    asking.then(found => found.data?.guide?.user_id != null && hasNotificationsOn(client, found.data.guide.user_id)),
  ])
  if (error != null) throw new Error(`guide notice: ${error.message}`)
  const guide = data?.guide ?? null
  // Of the same guide: another one may have been assigned between the two reads.
  const seen = its != null && its.guideId === guide?.id ? its.client : null
  const blocked = (): GuideNoticeBlock | null => {
    if (guide == null || seen == null) return 'client_not_visible'
    if (guide.user_id == null) return 'no_account'
    return notificationsOn ? null : 'notifications_off'
  }
  return {
    blocked:      blocked(),
    guide:        guide == null ? null : { id: guide.id, name: guide.full_name },
    assignmentNo: data?.guide_assignment_no ?? 0,
    dates:        seen?.start != null && seen.end != null ? { start: seen.start, end: seen.end } : null,
  }
}

async function hasNotificationsOn(client: DbClient, userId: string): Promise<boolean> {
  const { data, error } = await client.from('guide_push_subscriptions').select('id').eq('user_id', userId).limit(1)
  if (error != null) throw new Error(`guide notice: ${error.message}`)
  return data.length > 0
}
