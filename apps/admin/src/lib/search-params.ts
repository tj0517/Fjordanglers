import { z } from 'zod'
import { PERIOD_PRESETS, type PeriodInput } from '@fa/core/numbers/period'

/** What an address carries, checked: anything unknown, or given twice, counts as not given. */

export type Search = Record<string, string | string[] | undefined>

const day = z.iso.date().optional().catch(undefined)
const PeriodSearch = z.object({
  period: z.enum(PERIOD_PRESETS.map(p => p.key)).optional().catch(undefined),
  from:   day,
  to:     day,
})

/** The period of a screen; without a valid one the screen takes its default. */
export const periodOf = (search: Search): PeriodInput => PeriodSearch.parse(search)

const ReadyMessage = z.enum(['after-trip', 'review']).nullable().catch(null)

/** The ready message a card is opened with: from "Opieka", or from "Ask for a review" on Quality. */
export const readyMessageOf = (search: Search) => ReadyMessage.parse(search.message ?? null)
