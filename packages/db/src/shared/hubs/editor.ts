/**
 * The rules of the hub editor (FA-1.85; FA-7.14) — pure: no I/O, no React, safe to import from the
 * form (client) and from the server action alike. The table enforces the same limits
 * (`supabase/migrations/20261111000000_add_destination_hubs.sql`); this module gives the author a
 * readable message first, and the action re-checks everything on the server — the form's counters
 * are a convenience, never the guard.
 *
 * FA-7.14 (tj D1, 2026-12-16): /admin/hubs edits only what still lives in `destination_hubs` — the
 * hub's name on breadcrumbs and links, its season months and its species. Everything else a hub shows
 * is its page in /admin/pages.
 */

import { z } from 'zod'

export const H1_MAX = 120
export const SPECIES_MAX = 20
const SPECIES_NAME_MAX = 40

export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

const requiredText = (label: string, max: number) =>
  z.string().trim()
    .min(1, `${label} cannot be blank`)
    .max(max, `${label} is too long — ${max} characters at most`)

const month = z.number().int().min(1, 'A month is 1–12').max(12, 'A month is 1–12')

const months = (label: string) =>
  z.array(month)
    .max(12)
    .refine(list => new Set(list).size === list.length, `${label}: a month is listed twice`)

// ─── Payload ──────────────────────────────────────────────────────────────────

export const HubFieldsPayloadSchema = z.object({
  h1: requiredText('Name', H1_MAX),
  seasonMonths: months('Season'),
  peakMonths: months('Best months'),
  species: z.array(requiredText('Species name', SPECIES_NAME_MAX))
    .max(SPECIES_MAX, `At most ${SPECIES_MAX} species`)
    .refine(list => new Set(list.map(s => s.toLowerCase())).size === list.length, 'A species is listed twice'),
}).strict().superRefine((v, ctx) => {
  const peakOutside = v.peakMonths.filter(m => !v.seasonMonths.includes(m))
  if (peakOutside.length > 0) {
    ctx.addIssue({ code: 'custom', path: ['peakMonths'], message: `Best months must be inside the season (${peakOutside.map(m => MONTH_NAMES[m - 1]).join(', ')} are not)` })
  }
})

export type HubFieldsPayload = z.input<typeof HubFieldsPayloadSchema>
export type HubFieldsValues = z.output<typeof HubFieldsPayloadSchema>

// ─── Database constraint → sentence ───────────────────────────────────────────

/**
 * Fallback for a violation that got past the checks above (a caller that skipped the form, or a
 * rule added to the table and not yet here). Keyed by constraint name, not by message text.
 */
const CONSTRAINT_MESSAGES: Record<string, string> = {
  destination_hubs_h1_length: `The name cannot be blank and must be at most ${H1_MAX} characters.`,
  destination_hubs_season_months_valid: 'The season must be a list of months, 1–12.',
  destination_hubs_peak_months_valid: 'The best months must be inside the season.',
  destination_hubs_species_count: `At most ${SPECIES_MAX} species.`,
}

export function hubConstraintMessage(dbMessage: string): string | null {
  for (const [constraint, human] of Object.entries(CONSTRAINT_MESSAGES)) {
    if (dbMessage.includes(constraint)) return human
  }
  return null
}
