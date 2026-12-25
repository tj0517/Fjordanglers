/**
 * What the form "Ask for an offer" is filled in with (FA-A.42): the conversation, the model's answer, and
 * our check of it. SERVER-ONLY, on the site. Nothing is written: a person accepts or corrects it first.
 *
 * A deadline gets through only when its words stand in the message it names, written by the client or by us
 * to the client, and the day is a real one, not before that message and at most a year after it.
 */
import { z } from 'zod'
import type { DbClient } from '@fa/db/db-client'
import { offerBriefAnswer, OfferBriefError, type AskOfferBrief } from '../ai/read-offer-brief'
import type { ThreadEntry } from '../ai/read-inquiry'
import { readThread } from '../inquiries/ai-pass'
import { parseIsoDateStrict, warsawToday } from '../inquiries/dates'
import { quoteFinder } from './find-quote'
import { ANGLERS_MAX, SHORT_MAX, WANTS_MAX } from './request-text'

const QUOTE_MAX = 300
const YEAR_MS = 366 * 86_400_000

/** What the site answers, checked again where it arrives. Null: not in the conversation. */
export const OfferBriefSchema = z.object({
  wants:    z.string().min(1).max(WANTS_MAX).nullable(),
  dates:    z.string().min(1).max(SHORT_MAX).nullable(),
  anglers:  z.number().int().min(1).max(ANGLERS_MAX).nullable(),
  budget:   z.string().min(1).max(SHORT_MAX).nullable(),
  deadline: z.object({
    date:  z.string().refine(parseIsoDateStrict),
    /** The words it stands on, and who wrote them. */
    quote: z.string().min(1).max(QUOTE_MAX),
    by:    z.enum(['client', 'us']),
  }).nullable(),
})
export type OfferBrief = z.infer<typeof OfferBriefSchema>

/** What the client and we said to each other; a message of ours that never went out is not said. */
export const withClient = (thread: readonly ThreadEntry[]) =>
  thread.filter(e => e.kind !== 'guide_request' && e.kind !== 'note' && e.from !== 'guide' && e.to !== 'guide' && e.delivered)

type RawDeadline = NonNullable<z.infer<typeof offerBriefAnswer>['deadline']>

function checkDeadline({ message, quote: raw, date }: RawDeadline, thread: readonly ThreadEntry[]): OfferBrief['deadline'] {
  const quote = raw.replace(/\s+/g, ' ').trim()
  const entry = thread.find(e => e.ref === message)
  if (entry == null || quote.length > QUOTE_MAX || !parseIsoDateStrict(date)) return null
  if (quoteFinder([{ page: null, text: entry.text }])(quote) == null) return null
  const written = warsawToday(Date.parse(entry.at))
  if (date < written || Date.parse(date) - Date.parse(written) > YEAR_MS) return null
  return { date, quote, by: entry.from === 'client' ? 'client' : 'us' }
}

const textOrNull = (value: string | null, max: number) => {
  const text = value?.trim() ?? ''
  return text === '' || text.length > max ? null : text
}

export function checkOfferBrief(raw: unknown, thread: readonly ThreadEntry[]): OfferBrief {
  const parsed = offerBriefAnswer.safeParse(raw)
  if (!parsed.success) throw new OfferBriefError('the answer does not match the schema')
  const { wants, dates, anglers, budget, deadline } = parsed.data
  return {
    wants:    textOrNull(wants, WANTS_MAX),
    dates:    textOrNull(dates, SHORT_MAX),
    anglers:  anglers != null && anglers >= 1 && anglers <= ANGLERS_MAX ? anglers : null,
    budget:   textOrNull(budget, SHORT_MAX),
    deadline: deadline == null ? null : checkDeadline(deadline, thread),
  }
}

export async function readOfferBrief(client: DbClient, inquiryId: string, ask: AskOfferBrief): Promise<OfferBrief> {
  const { entries, facts } = await readThread(client, inquiryId)
  const { received_at, requested_dates, party_size, trip_length, country, form_answers } = facts
  const thread = withClient(entries)
  const answer = await ask({
    today: warsawToday(), thread, facts: { received_at, requested_dates, party_size, trip_length, country, form_answers },
  })
  const brief = checkOfferBrief(answer, thread)
  if (brief.deadline == null && offerBriefAnswer.parse(answer).deadline != null) {
    console.warn('[offer-brief] a deadline that did not pass the check, left empty:', inquiryId)
  }
  return brief
}
