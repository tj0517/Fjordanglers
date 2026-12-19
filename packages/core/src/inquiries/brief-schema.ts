/**
 * The zod schema of `inquiries.brief` (FA-1.55) — split out of `./brief` in FA-1.92 so the browser
 * wizard, which imports only the constants and helpers there, does not ship zod to the offer page.
 * What the brief is and why the schema is strict: see the header of `./brief`.
 *
 * Server-side only by convention: the public API route and the AI extraction import it.
 */

import { z } from 'zod'
import { DATES_MODES, FITNESS, MAX_BRIEF_DAYS, MAX_PEOPLE, PRIORITIES, daysBetween } from './brief'
import { MAX_SPECIES, WADING_LEVELS } from '@fa/db/shared/forms/form-texts'

const isoDate  = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
const isoMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be YYYY-MM')

/**
 * `CUR:<from>-<to>` or `CUR:<from>+`, both ends in integer cents (CLAUDE.md rule 6).
 * The labels the angler saw are rebuilt from it by `budgetBandLabel`, so the stored value
 * survives a copy change on the page.
 */
const budgetBand = z
  .string()
  .regex(/^[A-Z]{3}:\d{1,12}(?:-\d{1,12}|\+)$/, 'Budget band must be CUR:from-to or CUR:from+')

const briefObject = z
  .object({
    dates_mode:  z.enum(DATES_MODES),
    /** `exact` only. */
    date_from:   isoDate.optional(),
    /** `exact` only; the last day of fishing, so a one-day trip may omit it. */
    date_to:     isoDate.optional(),
    /**
     * `exact` only, design pass 2 (tj 2026-12-09): the separate days picked on a day-trip page
     * ("2 separate days of fishing"), ascending. When present, `date_from` is the first,
     * `date_to` the last (omitted for one day) and `days` their count.
     */
    dates:       z.array(isoDate).min(1).max(MAX_BRIEF_DAYS).optional(),
    /** `flexible` only. */
    flex_month:  isoMonth.optional(),
    days:        z.number().int().min(1).max(MAX_BRIEF_DAYS),
    anglers:     z.number().int().min(1).max(MAX_PEOPLE),
    non_anglers: z.number().int().min(0).max(MAX_PEOPLE),
    /** Optional since 2026-12-13: the form asks it (three answers: 1, 3, 5); older briefs carry 1–5. */
    skill_level: z.number().int().min(1).max(5).optional(),
    /** The form no longer asks it (tj 2026-12-13); older briefs carry it. */
    priority:    z.enum(PRIORITIES).optional(),
    /**
     * Until design pass 2, batch 10 (tj 2026-12-09): "How much walking are you up for?" and "Is
     * wading fine?". The form now asks one optional question instead (`wading`); these stay for the
     * inquiries that carry them.
     */
    fitness:     z.enum(FITNESS).optional(),
    wading_ok:   z.boolean().optional(),
    /** Batch 10: "How do you feel about wading and walking?" — optional. */
    wading:      z.enum(WADING_LEVELS).optional(),
    /** Batch 10: "Anything your guide should know?" under it (a bad knee, children) — optional. */
    wading_note: z.string().trim().min(1).max(500).optional(),
    /** Batch 10: "What would you like to catch?" — the species picked, by name, as the page listed them. */
    species:     z.array(z.string().trim().min(1).max(60)).min(1).max(MAX_SPECIES).optional(),
    /** Batch 10: "No preference — whatever's best that week" (never together with `species`). */
    species_any: z.literal(true).optional(),
    /** `fixed` pages: the angler confirmed the price shown on the page. */
    budget_ack:  z.boolean().optional(),
    /** `custom` pages: which band of the page's indicative range they are planning for. */
    budget_band: budgetBand.optional(),
    /** An archetype of a `custom` page, when the form offered one. */
    selected_option_id: z.string().uuid().optional(),
  })
  .strict()

/**
 * A brief must not be able to describe two different trips at once: `exact` carries dates
 * and no month, `flexible` carries a month and no dates. Anything else is a 400 — the form
 * that produced it is broken, and storing it would leave FA guessing which half is true.
 */
export const briefSchema = briefObject.superRefine((b, ctx) => {
  if (b.species != null && b.species_any === true) {
    ctx.addIssue({ code: 'custom', path: ['species_any'], message: 'No preference cannot come with picked species' })
  }
  if (b.dates_mode === 'exact') {
    if (b.date_from == null) {
      ctx.addIssue({ code: 'custom', path: ['date_from'], message: 'Exact dates need a start date' })
    }
    if (b.flex_month != null) {
      ctx.addIssue({ code: 'custom', path: ['flex_month'], message: 'Exact dates cannot also carry a flexible month' })
    }
    if (b.dates != null) {
      const ascending = b.dates.every((d, i) => i === 0 || d > b.dates![i - 1]!)
      const last = b.dates[b.dates.length - 1]!
      if (!ascending) {
        ctx.addIssue({ code: 'custom', path: ['dates'], message: 'The days must be ascending, each once' })
      } else if (b.date_from !== b.dates[0] || (b.date_to ?? b.date_from) !== last || b.days !== b.dates.length) {
        ctx.addIssue({ code: 'custom', path: ['dates'], message: 'The days must match date_from, date_to and days' })
      }
    }
    if (b.date_from != null && b.date_to != null) {
      if (b.date_to < b.date_from) {
        ctx.addIssue({ code: 'custom', path: ['date_to'], message: 'The last day cannot be before the first' })
      } else if (daysBetween(b.date_from, b.date_to) + 1 > MAX_BRIEF_DAYS) {
        ctx.addIssue({ code: 'custom', path: ['date_to'], message: `A trip cannot span more than ${MAX_BRIEF_DAYS} days` })
      }
    }
  } else {
    if (b.flex_month == null) {
      ctx.addIssue({ code: 'custom', path: ['flex_month'], message: 'Flexible dates need a month' })
    }
    if (b.date_from != null || b.date_to != null || b.dates != null) {
      ctx.addIssue({ code: 'custom', path: ['date_from'], message: 'Flexible dates cannot also carry exact dates' })
    }
  }
})

export type Brief = z.infer<typeof briefObject>
