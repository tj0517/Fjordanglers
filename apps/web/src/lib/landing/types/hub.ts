/**
 * Section types of country hub pages (`landing_pages.kind = 'hub'`) — lane C's slot (FA-7.14,
 * docs/tasks/_cms-tory.md). Client-safe: zod only, like section-types.ts, which merges this list into
 * the type registry. Each type's renderer is one `defineSection` line in
 * src/components/landing/section-registry.tsx.
 *
 * The hub's live-data blocks: what they show is read when the page renders — never copied into the
 * section — so a new active offer, guide, review or article appears without editing the page. The
 * section holds only its words. Every type draws its own frame (today's hub look, its photo
 * backgrounds), so the panel's background choice does not apply to them.
 *
 * `{place}` in any text of these types is replaced, when the page renders, by the name of the page's
 * hub ("Norway", "Patagonia"); a page whose hub cannot be told drops it with the word before it
 * ("Tell us your dates for {place}" → "Tell us your dates"). See src/lib/hubs/place.ts.
 */
import { z } from 'zod'
import type { SectionType } from '../section-types'

// Own copies of section-types.ts's field helpers: that file imports this one, so this one may import
// only its types (a value import would be circular).
const PLACE_HINT = 'Write {place} for the hub’s name (“Norway”, “Patagonia”).'
const eyebrow = z.string().max(60).nullable().meta({ title: 'Eyebrow', description: 'Small line above the heading (optional).' })
const heading = z.string().max(160).nullable().meta({ title: 'Heading (H2)', description: PLACE_HINT })
const subtitle = z.string().max(400).nullable().meta({ title: 'Subtitle', description: PLACE_HINT })
const noPhotos = (type: string) => z.array(z.unknown()).max(0, `${type} takes no section photos`)
const noItems = (type: string) => z.array(z.unknown()).max(0, `${type} takes no items`)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LINK = /^(\/(?!\/)\S*|#[A-Za-z0-9_-]+|https:\/\/\S+)$/

const HUB_GUIDES_MAX = 12
const HUB_ARTICLES_MAX = 6
/** How many articles the automatic list shows — today's hub. */
export const HUB_ARTICLES_AUTO = 3

export const hubOffersSchema = z.object({
  eyebrow,
  heading,
  photos: noPhotos('hub_offers'),
  items: noItems('hub_offers'),
})
export type HubOffersData = z.output<typeof hubOffersSchema>

export const hubSeasonSchema = z.object({
  eyebrow,
  heading,
  body: z.string().max(600).nullable().meta({ title: 'Note under the bar', description: `Plain text. ${PLACE_HINT}` }),
  photos: noPhotos('hub_season'),
  items: noItems('hub_season'),
})
export type HubSeasonData = z.output<typeof hubSeasonSchema>

export const hubGuidesSchema = z.object({
  eyebrow,
  heading,
  subtitle,
  photos: noPhotos('hub_guides'),
  items: z.array(z.object({
    guide_id: z.string().regex(UUID, 'Pick a guide from the list').meta({ title: 'Guide', 'x-widget': 'guide-ref' }),
  })).max(HUB_GUIDES_MAX).meta({
    title: 'Guides',
    description: 'Empty = every guide on the hub’s active offers, automatically. Pick guides to show only those, in this order. A guide whose profile is not public is not shown.',
  }),
})
export type HubGuidesData = z.output<typeof hubGuidesSchema>

export const hubReviewsSchema = z.object({
  photos: noPhotos('hub_reviews'),
  items: noItems('hub_reviews'),
})
export type HubReviewsData = z.output<typeof hubReviewsSchema>

export const hubArticlesSchema = z.object({
  eyebrow,
  heading,
  photos: noPhotos('hub_articles'),
  items: z.array(z.object({
    post_id: z.string().regex(UUID, 'Pick an article from the list').meta({ title: 'Article', 'x-widget': 'post-ref' }),
  })).max(HUB_ARTICLES_MAX).meta({
    title: 'Articles',
    description: `Empty = the ${HUB_ARTICLES_AUTO} newest published articles about the hub’s countries, automatically. Pick articles to show only those. An article that is not published is not shown.`,
  }),
})
export type HubArticlesData = z.output<typeof hubArticlesSchema>

export const hubDestinationsSchema = z.object({
  eyebrow,
  heading,
  photos: noPhotos('hub_destinations'),
  items: noItems('hub_destinations'),
})
export type HubDestinationsData = z.output<typeof hubDestinationsSchema>

export const hubPlanSchema = z.object({
  eyebrow,
  heading,
  subtitle,
  photos: noPhotos('hub_plan'),
  items: z.array(z.object({
    label: z.string().trim().min(1, 'Button label is required').max(40).meta({ title: 'Button label' }),
    href: z.string().trim().max(300).regex(LINK, 'A link starts with "/", "#" or "https://"').meta({ title: 'Button link' }),
  })).max(1).meta({ title: 'Button', description: 'None = no button.' }),
})
export type HubPlanData = z.output<typeof hubPlanSchema>

export const HUB_SECTION_TYPES: ReadonlyArray<readonly [type: string, def: SectionType]> = [
  ['hub_offers', { label: 'Hub: trips', description: 'The active offers in the hub’s countries, with the species filter — read live, never typed in. No active offer = nothing drawn.', schema: hubOffersSchema, width: 'full' }],
  ['hub_season', { label: 'Hub: season bar', description: 'Twelve months — peak, in season, closed — from the hub’s season months in /admin/hubs, with this note and the hub’s species.', schema: hubSeasonSchema, width: 'full' }],
  ['hub_guides', { label: 'Hub: guides', description: 'Portraits linking to the guides’ profiles: automatic (the guides on the hub’s active offers) or picked by hand.', schema: hubGuidesSchema, width: 'full' }],
  ['hub_reviews', { label: 'Hub: angler quote', description: 'The newest published review from the hub’s offers, else the hub’s active testimonial. None = nothing drawn.', schema: hubReviewsSchema, width: 'full' }],
  ['hub_articles', { label: 'Hub: articles', description: 'Journal cards: automatic (the newest articles about the hub’s countries) or picked by hand.', schema: hubArticlesSchema, width: 'full' }],
  ['hub_destinations', { label: 'Hub: other destinations', description: 'A photo tile for each other hub on the site, read live.', schema: hubDestinationsSchema, width: 'full' }],
  ['hub_plan', { label: 'Hub: plan your trip', description: `The “Plan your trip” block on a photo background: eyebrow, heading, text and one button. ${PLACE_HINT} Shared between pages, it names each page’s own hub.`, schema: hubPlanSchema, width: 'full' }],
]
