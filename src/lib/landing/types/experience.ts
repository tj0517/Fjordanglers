/**
 * Section types of experience pages (`landing_pages.kind = 'experience'`) — lane B's slot (FA-7.13,
 * docs/tasks/_cms-tory.md). Client-safe: zod only, like section-types.ts, which merges this list into
 * the type registry. A type added here needs its renderer as one `defineSection` line in
 * src/components/landing/section-registry.tsx — nothing else in the shared files changes.
 *
 * `offer_prices` — "Price": the offer's price table (days × anglers), read from `experience_prices`
 * at render, never stored in the section (contract, docs/tasks/_cms-tory.md). Its own fields are only
 * `eyebrow`, `heading` and `body`; the panel shows no rows to fill. The data layer
 * (src/lib/supabase/landing-experience.ts) puts the offer's current rows into `items` of the page it
 * hands to the route, and the renderer validates them with `offerPricesRenderSchema` — a stored row
 * would fail the panel's schema (`items` takes none), so a row never comes from the database.
 */
import { z } from 'zod'
import type { SectionType } from '../section-types'

/** What the panel edits and saves: three texts, no rows, no photos. */
export const offerPricesSchema = z.object({
  eyebrow: z.string().max(60).nullable().meta({ title: 'Eyebrow', description: 'Small line above the heading (optional).' }),
  heading: z.string().max(160).nullable().meta({ title: 'Heading (H2)' }),
  body: z.string().max(600).nullable().meta({ title: 'Note under the table', description: 'Plain text, e.g. the weather policy. The rows come from the offer’s price list.' }),
  photos: z.array(z.unknown()).max(0, 'offer_prices takes no section photos'),
  items: z.array(z.unknown()).max(0, 'The rows come from the offer’s price list, not from the section'),
})
export type OfferPricesData = z.output<typeof offerPricesSchema>

/** One cell of the table as the data layer computes it: the angler's total (guide price + FA fee). */
export const offerPriceRowSchema = z.object({
  days: z.number().int().min(1),
  anglers: z.number().int().min(1),
  total_cents: z.number().int().min(0),
  currency: z.string().regex(/^[A-Z]{3}$/),
})
export type OfferPriceRow = z.output<typeof offerPriceRowSchema>

/** What the renderer draws: the three texts and the offer's rows put in at render. */
export const offerPricesRenderSchema = offerPricesSchema.extend({
  items: z.array(offerPriceRowSchema).max(200),
})
export type OfferPricesRenderData = z.output<typeof offerPricesRenderSchema>

export const EXPERIENCE_SECTION_TYPES: ReadonlyArray<readonly [type: string, def: SectionType]> = [
  ['offer_prices', {
    label: 'Offer price table',
    description: 'Days × anglers with the total per group, read from the offer’s price list when the page is drawn. On an experience page only; elsewhere it draws nothing.',
    schema: offerPricesSchema,
    width: 'flow',
  }],
]
