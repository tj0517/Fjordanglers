/** "Notify guide" on the Offer tab (FA-M.24): what the browser gets, and its texts. */
import type { LastOfferNotice, OfferNoticeBlock } from '@fa/core/offers/guide-offer'
import type { SaveResult } from './save-result'

export interface NoticeView {
  /** Why the button is inactive, as a person reads it; null when it works. */
  reason: string | null
  /** The client's card in the guide app; null while the guide could not open it. */
  link:   string | null
  /** The guide assigned now, in this assignment; null: not notified yet. */
  last:   LastOfferNotice | null
}

export const NOT_NOTIFIED: Extract<SaveResult, { ok: false }> =
  { ok: false, reason: 'refused', message: 'The notification didn\'t go out. Try again.' }

export function blockText(blocked: OfferNoticeBlock, guide: string): string {
  switch (blocked) {
    case 'offer_not_confirmed': return 'Confirm the offer first'
    case 'client_not_visible':  return 'The guide can\'t see this client yet'
    case 'no_account':          return `${guide} has no account`
    case 'notifications_off':   return `${guide} has notifications off`
  }
}
