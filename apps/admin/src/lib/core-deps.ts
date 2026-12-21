/**
 * What the panel gives the inquiry engine (`@fa/core`), as apps/web/src/lib/core-deps.ts does for the
 * site. The panel has no Stripe key: it asks the site to switch a link off. SERVER-ONLY.
 */
import { voyageEmbedder } from '@fa/core/archive/embedder'
import type { ArchiveIndexDeps } from '@fa/core/archive/indexing'
import { fetchEurRateOn } from '@fa/core/eur-rate'
import { env } from '@fa/db/env'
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

export const offerDeps = (inquiryId: string): OfferDeps => ({
  fetchEurRateOn,
  switchOffLink: linkId => callSite('/api/deposit-link-off', { inquiryId, linkId }, 15_000),
  funnel:        funnelDeps,
})

/** The archive's embeddings provider (FA-A.14). The key is read at call time; without it indexing reports so. */
export const archiveDeps: ArchiveIndexDeps = {
  embedder: voyageEmbedder({ get apiKey() { return env.VOYAGE_API_KEY } }),
}