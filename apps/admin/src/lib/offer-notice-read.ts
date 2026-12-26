/** Reads what "Notify guide" shows (FA-M.24). SERVER-ONLY; the page has already asked who is calling. */
import type { DbClient } from '@fa/db/db-client'
import { guideClientPath, readLastOfferNotice, readOfferNotice } from '@fa/core/offers/guide-offer'
import { publicSiteUrl } from './cms/public-site'
import { blockText, type NoticeView } from './offer-notice'

export async function readNoticeView(client: DbClient, inquiryId: string): Promise<NoticeView> {
  const notice = readOfferNotice(client, inquiryId)
  const [{ blocked, guide }, last] = await Promise.all([notice, readLastOfferNotice(client, inquiryId, notice)])
  // The link needs an account, not notifications.
  const opens = blocked == null || blocked === 'notifications_off'
  return {
    reason: blocked == null ? null : blockText(blocked, guide?.name ?? 'The guide'),
    link:   opens ? new URL(guideClientPath(inquiryId), publicSiteUrl()).href : null,
    last,
  }
}
