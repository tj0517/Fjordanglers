'use server'

import { dataChanged } from '@/lib/data-changed'
import { requireStaff } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import {
  CreateLinkInput, draftCardOffer, DraftOfferInput, OfferError, OfferFactsSchema, saveCardOffer, SaveOfferInput,
  type OfferFacts,
} from '@fa/core/offers/card-offer'
import { askSite, isSiteBehind, SITE_BEHIND_TEXT, SiteError } from '@/lib/cms/public-site'
import { offerDeps } from '@/lib/core-deps'
import type { SaveResult } from '@/lib/save-result'

// The offer of the inquiry card (FA-A.26). Each action: who is calling, then the shape of the input, then
// one @fa/core function with that person's id. Arguments are `unknown`: anyone can post anything here. An
// amount is taken only where a person sets one: the prices typed in "Edit" and those confirmed before the
// link is created (FA-A.46), and @fa/core checks them. The site does what needs a key the panel does not hold.

const refused = (message: string): SaveResult => ({ ok: false, reason: 'refused', message })
const BAD_INPUT = refused('Not saved: this value is not valid.')

function failed(error: unknown, where: string): SaveResult {
  if (error instanceof OfferError) return { ok: false, reason: error.stale ? 'stale' : 'refused', message: error.message }
  console.error(`[admin/offers] ${where} failed:`, error instanceof Error ? error.message : error)
  return refused('Not saved. Please try again.')
}

async function refresh(inquiryId: string): Promise<void> {
  await dataChanged('/inquiries')
  await dataChanged(`/inquiries/${inquiryId}`)
}

export type DraftAnswer = SaveResult | { ok: false; reason: 'open'; message: string; facts: OfferFacts }

/** Reads the conversation (on the site, which holds the AI key) and saves the draft when nothing is missing. */
export async function draftOffer(input: unknown): Promise<DraftAnswer> {
  const { userId } = await requireStaff()
  const parsed = DraftOfferInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, expectedOfferId } = parsed.data

  let facts: OfferFacts
  try {
    const answer = await askSite('/api/offer-draft-read', { inquiryId, actorId: userId }, 90_000)
    const read = OfferFactsSchema.safeParse(answer != null && typeof answer === 'object' && 'facts' in answer ? answer.facts : null)
    if (!read.success) return refused('The conversation could not be read. Please try again.')
    facts = read.data
  } catch (error) {
    console.error('[admin/offers] reading the conversation failed:', error instanceof Error ? error.message : error)
    return refused('The conversation could not be read. Please try again.')
  }

  try {
    const result = await draftCardOffer(createServiceClient(), inquiryId, facts, {
      expectedOfferId, actor: { kind: 'admin', id: userId },
    }, offerDeps(inquiryId))
    await refresh(inquiryId)
    return result.kind === 'saved' ? { ok: true } : { ok: false, reason: 'open', message: result.message, facts: result.facts }
  } catch (error) {
    await refresh(inquiryId)
    return failed(error, 'draft')
  }
}

/** A person's draft or change. The server decides the amounts: from the price list, the typed prices, or those set by hand before. */
export async function saveOffer(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = SaveOfferInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId } = parsed.data
  try {
    await saveCardOffer(createServiceClient(), parsed.data, { kind: 'admin', id: userId }, offerDeps(inquiryId))
    return { ok: true }
  } catch (error) {
    return failed(error, 'save')
  } finally {
    await refresh(inquiryId)
  }
}

export type LinkAnswer = { ok: true; url: string; warning: string | null } | Exclude<SaveResult, { ok: true }>

/** Sends the site what the person confirmed: which offer they saw, its amounts and the text of the payment page. Nothing is created before this. */
export async function createLink(input: unknown): Promise<LinkAnswer> {
  const { userId } = await requireStaff()
  const parsed = CreateLinkInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: 'Not a valid request.' }
  const { inquiryId } = parsed.data
  try {
    // Longer than a refresh: the site waits for Stripe and the phase changes.
    const answer = await askSite('/api/deposit-link-create', { ...parsed.data, actorId: userId }, 30_000)
    const url = answer != null && typeof answer === 'object' && 'url' in answer && typeof answer.url === 'string' ? answer.url : null
    if (url == null) return { ok: false, reason: 'refused', message: 'No link came back. Reload the inquiry.' }
    const warning = answer != null && typeof answer === 'object' && 'warning' in answer && typeof answer.warning === 'string' ? answer.warning : null
    return { ok: true, url, warning }
  } catch (error) {
    if (error instanceof SiteError && error.status === 422 && error.reason != null) {
      return { ok: false, reason: error.reason.includes('changed in the meantime') ? 'stale' : 'refused', message: error.reason }
    }
    if (isSiteBehind(error)) return { ok: false, reason: 'refused', message: SITE_BEHIND_TEXT }
    console.error('[admin/offers] creating the link failed:', error instanceof Error ? error.message : error)
    return { ok: false, reason: 'refused', message: 'The link could not be created. Please try again.' }
  } finally {
    await refresh(inquiryId)
  }
}
