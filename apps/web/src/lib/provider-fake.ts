/**
 * PROVIDERS_DEV_FAKE — local stand-ins for Stripe and the AI, for the browser test and the live walk of
 * the offer on the panel's card (FA-A.26, tj 2026-12-20). The twin of RESEND_DEV_FAKE.
 *
 * With the flag set the site's Stripe client is this fake: a payment link is
 * `https://buy.stripe.test/<id>`, switching one off succeeds, and every other Stripe call throws, so
 * nothing silently pretends to work. The AI read of the offer draft returns no facts, so the form opens
 * for a person to fill. The read of a guide's conversations (FA-A.15) proposes nothing. The read of a
 * client's offer file (FA-A.36) takes lines like "House: the lodge", the read of a conversation for an
 * order of an offer (FA-A.42) lines like "Budget: EUR 5000". Nothing leaves the machine.
 *
 * Production refuses to start with the flag set — see assertNoProviderFakeInProduction() in src/lib/env.ts.
 *
 * SERVER-ONLY.
 */
import { randomBytes } from 'node:crypto'
import type Stripe from 'stripe'
import type { AskGuideFacts } from '@fa/core/ai/read-guide-facts'
import type { AskLocationFacts } from '@fa/core/ai/read-location-facts'
import type { AskModel } from '@fa/core/ai/read-offer'
import type { AskOfferBrief } from '@fa/core/ai/read-offer-brief'
import type { AskOfferFile, OfferFileEntry } from '@fa/core/ai/read-offer-file'
import { OFFER_FIELD_LABELS, OFFER_FIELDS } from '@fa/core/offers/fields'

export function areProvidersFaked(): boolean {
  return process.env.PROVIDERS_DEV_FAKE === '1'
}

const id = (prefix: string) => `${prefix}_fake${randomBytes(6).toString('hex')}`
const logged = <T>(what: string, result: T): T => {
  console.info(`[stripe] PROVIDERS_DEV_FAKE=1 — not sent: ${what}`)
  return result
}

const RESOURCES: Record<string, Record<string, (...args: never[]) => Promise<unknown>>> = {
  products:     {
    create: async () => logged('products.create', { id: id('prod') }),
    update: async () => logged('products.update', {}),
  },
  prices:       { create: async () => logged('prices.create', { id: id('price') }) },
  paymentLinks: {
    create: async () => { const link = id('plink'); return logged('paymentLinks.create', { id: link, url: `https://buy.stripe.test/${link}` }) },
    update: async () => logged('paymentLinks.update', {}),
  },
}

/** The payment pages of a link (FA-A.38): there are none. */
const NO_PAGES = { sessions: { list: () => logged('checkout.sessions.list', { data: [], async *[Symbol.asyncIterator]() {} }) } }

/** A Stripe client that answers the deposit-link calls locally and refuses everything else. */
export function fakeStripe(): Stripe {
  return new Proxy({} as Stripe, {
    get: (_target, resource) => {
      if (typeof resource !== 'string') return undefined
      if (resource === 'checkout') return NO_PAGES
      const methods = RESOURCES[resource]
      return new Proxy({}, {
        get: (_m, method) => {
          const call = typeof method === 'string' ? methods?.[method] : undefined
          if (call != null) return call
          return () => { throw new Error(`PROVIDERS_DEV_FAKE: stripe.${resource}.${String(method)} is not faked`) }
        },
      })
    },
  })
}

/** The AI read of the offer draft: no facts, so the form opens for a person to fill. */
export const fakeAsk: AskModel = async () => {
  console.info('[ai] PROVIDERS_DEV_FAKE=1 — not sent: offer draft read')
  return { guide: null, item: null, anglers: null, days: null, date_from: null, date_to: null }
}

/**
 * The reply draft on the panel's card (FA-A.24): a fixed text that names the hint, the channel and the follow-up, so a
 * walk through the composer shows what reached the model. In the `<email>` block draftReply expects.
 */
export async function fakeDraftComplete(prompt: string): Promise<string> {
  console.info('[ai] PROVIDERS_DEV_FAKE=1 — not sent: reply draft')
  const hint = /=== WHAT THIS REPLY SHOULD DO ===\n[^\n]*\n([\s\S]*?)\n=== OUTPUT FORMAT ===/.exec(prompt)?.[1]?.trim()
  const followUp = /=== FOLLOW-UP ===\nThis message is (.*?)\./.exec(prompt)?.[1]
  const about = `${followUp ? ` for ${followUp}` : ''}${hint ? ` (asked for: ${hint})` : ''}`
  return prompt.includes('=== SMS ===')
    ? `<email>Hi, thanks for the details! Test SMS draft${about}. Which dates work for you?</email>`
    : `<email>Hi,\n\nThank you for your message. This is a test draft${about}.\n\nBest regards,\nFjordAnglers</email>`
}

/** The read of a guide's conversations (FA-A.15): no proposals, no tokens, no cost. */
export const fakeGuideFacts: AskGuideFacts = async () => {
  console.info('[ai] PROVIDERS_DEV_FAKE=1 — not sent: guide facts read')
  return { answer: { items: [] }, usage: { inputTokens: 0, outputTokens: 0 }, model: 'fake' }
}

/** The read of guides' conversations for a location (FA-A.17): no proposals, no tokens, no cost. */
export const fakeLocationFacts: AskLocationFacts = async () => {
  console.info('[ai] PROVIDERS_DEV_FAKE=1 — not sent: location facts read')
  return { answer: { items: [] }, usage: { inputTokens: 0, outputTokens: 0 }, model: 'fake' }
}

/**
 * The read of a client's offer file (FA-A.36): each line "House: the lodge" is a value of that field, by
 * the name it has on the card; the same name on more lines gives options. The quotes are checked as real ones are.
 */
export const fakeOfferFile: AskOfferFile = async ({ text }) => {
  console.info('[ai] PROVIDERS_DEV_FAKE=1 — not sent: offer file read')
  const lines = text.split('\n').map(l => l.trim())
  const answer = Object.fromEntries(OFFER_FIELDS.map(field => [field, lines.flatMap((l): OfferFileEntry[] => {
    const label = `${OFFER_FIELD_LABELS[field]}: `
    return l.startsWith(label) ? [{ value: l.slice(label.length), quotes: [l] }] : []
  })]))
  return { answer, usage: { inputTokens: 0, outputTokens: 0 }, model: 'fake' }
}

/**
 * The read of a conversation for an order of an offer (FA-A.42): the client's lines "Wants: …", "Dates: …",
 * "Anglers: 2", "Budget: …", and "Offer by 2027-01-10: words of the message" for the deadline, whose words
 * are checked as real ones are. A line "Reading fails" makes it fail.
 */
export const fakeOfferBrief: AskOfferBrief = async ({ thread }) => {
  console.info('[ai] PROVIDERS_DEV_FAKE=1 — not sent: conversation read for an offer')
  const lines = thread.filter(e => e.from === 'client').flatMap(e => e.text.split('\n').map(text => ({ ref: e.ref, text: text.trim() })))
  if (lines.some(l => l.text === 'Reading fails')) throw new Error('PROVIDERS_DEV_FAKE: asked to fail')
  const after = (label: string) => lines.findLast(l => l.text.startsWith(`${label}: `))?.text.slice(label.length + 2) ?? null
  const anglers = after('Anglers')
  const deadline = lines.flatMap(({ ref, text }) => {
    const [, date, quote] = /^Offer by (\d{4}-\d{2}-\d{2}): (.+)$/.exec(text) ?? []
    return date == null ? [] : [{ message: ref, quote, date }]
  }).at(-1) ?? null
  return { wants: after('Wants'), dates: after('Dates'), anglers: anglers == null ? null : Number(anglers), budget: after('Budget'), deadline }
}
