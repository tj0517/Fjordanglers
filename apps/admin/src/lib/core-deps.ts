/**
 * What the panel gives the inquiry engine (`@fa/core`), as apps/web/src/lib/core-deps.ts does for the
 * site. The panel has no Stripe key: it asks the site to switch a link off. SERVER-ONLY.
 */
import { GuideFactsReplySchema } from '@fa/core/ai/read-guide-facts'
import { voyageEmbedder } from '@fa/core/archive/embedder'
import type { ArchiveIndexDeps } from '@fa/core/archive/indexing'
import { fetchEurRateOn } from '@fa/core/eur-rate'
import { env } from '@fa/db/env'
import type { ExtractionDeps } from '@fa/core/guides/extract-facts'
import type { LocationExtractionDeps } from '@fa/core/locations/extract-facts'
import type { DeleteDeps } from '@fa/core/inquiries/delete-inquiry'
import type { FunnelDeps } from '@fa/core/inquiries/funnel-facts'
import type { RecordPastPaymentDeps } from '@fa/core/inquiries/history'
import type { OfferDeps } from '@fa/core/offers/card-offer'
import { OfferBriefSchema, type OfferBrief } from '@fa/core/offers/offer-brief'
import { OfferFileReadingSchema, type OfferFileReading } from '@fa/core/offers/read-offer-file'
import { askSite, callSite } from './cms/public-site'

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

/** For `deleteInquiry()` (FA-A.38): the link off and its open payment pages closed. Throws when the site or Stripe did not. */
export const deleteDeps = (inquiryId: string): DeleteDeps => ({
  closeLink: linkId => callSite('/api/deposit-link-off', { inquiryId, linkId, closePages: true }, 30_000),
})

/** The archive's embeddings provider (FA-A.14). The key is read at call time; without it indexing reports so. */
export const archiveDeps: ArchiveIndexDeps = {
  embedder: voyageEmbedder({ get apiKey() { return env.VOYAGE_API_KEY } }),
}
/**
 * A run that reads a guide's conversations (FA-A.15): the archive is searched here, with the panel's
 * Voyage key; the model is called by the site, which holds the Anthropic key, one task per request.
 */
export const guideFactsDeps = (guideId: string, actorId: string): ExtractionDeps => ({
  ...archiveDeps,
  ask: async ({ task, messageIds }) =>
    GuideFactsReplySchema.parse(await askSite('/api/guide-facts-read', { guideId, actorId, task, messageIds }, 110_000)),
})

/** A run for one location (FA-A.17): the messages are found here, by name; the site reads them with the model. */
export const locationFactsDeps = (locationId: string, actorId: string): LocationExtractionDeps => ({
  ask: async messageIds =>
    GuideFactsReplySchema.parse(await askSite('/api/location-facts-read', { locationId, actorId, messageIds }, 110_000)),
})

/** One reading of a client's offer file (FA-A.36): the site loads the file and asks the model; its answer is checked here again. */
export const readOfferFileOnSite = async (inquiryId: string, fileId: string, actorId: string): Promise<OfferFileReading> =>
  OfferFileReadingSchema.parse(await askSite('/api/offer-file-read', { inquiryId, fileId, actorId }, 115_000))

/** What the form "Ask for an offer" is filled in with (FA-A.42): the site reads the conversation; its answer is checked here again. */
export const readOfferBriefOnSite = async (inquiryId: string, actorId: string): Promise<OfferBrief> =>
  OfferBriefSchema.parse(await askSite('/api/offer-brief-read', { inquiryId, actorId }, 60_000))

/** The mail to the person who prepares the offer (FA-A.42). Throws when it did not go out, or did not answer in time. */
export const mailOfferRequestFromSite = (inquiryId: string, requestId: string, actorId: string): Promise<void> =>
  callSite('/api/offer-request-email', { inquiryId, requestId, actorId }, 30_000)

/** "Notify guide" (FA-M.24): the site holds the push keys and works out whom to tell what. Throws when no device was reached. */
export const notifyGuideFromSite = (inquiryId: string, actorId: string): Promise<void> =>
  callSite('/api/guide-offer-push', { inquiryId, actorId }, 20_000)

/** "Notify" after "Change dates" (FA-A.38): the same sending, about the new dates. */
export const notifyGuideOfDatesFromSite = (inquiryId: string, actorId: string): Promise<void> =>
  callSite('/api/guide-offer-push', { inquiryId, actorId, about: 'dates' }, 20_000)
