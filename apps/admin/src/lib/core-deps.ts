/**
 * What the panel gives the inquiry engine (`@fa/core`), as apps/web/src/lib/core-deps.ts does for the
 * site. The panel has no Stripe key: it asks the site to switch a link off. SERVER-ONLY.
 */
import { fetchEurRateOn } from '@fa/core/eur-rate'
import type { FunnelDeps } from '@fa/core/inquiries/funnel-facts'
import type { RecordPastPaymentDeps } from '@fa/core/inquiries/history'
import type { OfferDeps } from '@fa/core/offers/card-offer'
import { callSite } from './cms/public-site'

/**
 * The funnel facts of a phase change. The site reads the AI's facts only while AI_PHASE_ENABLED is on;
 * while it is off nothing writes them, so reading them here needs no second switch.
 */
export const funnelDeps: FunnelDeps = { readAiFacts: true, fetchEurRateOn }

/** For `recordPastPayment()`, which records nothing when the link cannot be switched off. */
export const pastPaymentDeps = (inquiryId: string): RecordPastPaymentDeps => ({
  fetchEurRateOn,
  // Longer than a refresh: the site waits for Stripe.
  deactivatePaymentLink: linkId => callSite('/api/deposit-link-off', { inquiryId, linkId }, 15_000),
})

/** For the offer of the card (FA-A.26): a link of an old amount is switched off by the site, which holds the key. */
export const offerDeps = (inquiryId: string): OfferDeps => ({
  fetchEurRateOn,
  switchOffLink: linkId => callSite('/api/deposit-link-off', { inquiryId, linkId }, 15_000),
  funnel:        funnelDeps,
})
