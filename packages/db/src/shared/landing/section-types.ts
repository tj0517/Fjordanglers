/**
 * Section types (FA-7.01, split out in FA-7.02): `landing_sections.type` → its name in the panel and
 * the zod schema of its content. Client-safe (zod only): the renderer
 * (src/components/landing/section-registry.tsx) pairs each schema with its component, the panel
 * (src/actions/landing.ts) validates every save with the same schema, and the panel's form is
 * generated from it (`sectionFormSchema`). One schema validates read and write.
 *
 * A schema sees a section's content: `{ eyebrow, heading, subtitle, body, photos, items }`. Text
 * fields arrive as null when empty (the read's `nonEmpty`; the save action applies the same rule).
 * A content field a schema does not declare is not shown in the panel and is cleared on save.
 *
 * Adding a type: write its schema here and its component in the registry. The form reads
 * from the schema:
 *   - `.meta({ title })`          the field's label (otherwise the key, humanised)
 *   - `.meta({ description })`    the hint under the field
 *   - `.meta({ 'x-widget': 'markdown' })`  a multi-line Markdown box instead of a one-line input
 *   - `.meta({ 'x-widget': 'guide-ref' | 'offer-ref' })`  a dropdown of active guides / offers (FA-7.04 D8)
 *   - `.meta({ 'x-widget': 'post-ref' })`  a dropdown of published blog posts (FA-7.07)
 *   - `landingPhotoInputSchema`   a photo field ("Replace", alt, crop point)
 *   - `.max(0)` on an array       the field is not shown (the type does not use it)
 *   - `.meta({ 'x-widget': 'hidden' })`  the field is not shown, but its stored value is kept on save
 *   - `.meta({ 'x-widget': 'pdf' })`  a PDF upload into the page's folder of the `landing` bucket (the path is stored)
 *   - arrays of objects           an item list: add, remove, move up / down
 * Photo fields in a type schema drop the read-time `url` (zod strips unknown keys); a component
 * that draws them builds the URL with `landingPhotoUrl` from photo.ts.
 *
 * FA-7.04 types (the Iceland pages, reusable on any hub — no name says "iceland"): every word,
 * price and photo is a field; an empty field is not drawn (PAGES.md "Zaślepki"). Money is integer
 * cents + a currency picked from a list (CLAUDE.md rule 6). Guides and offers are pointed at by id;
 * what the page shows of them (first name, photo, base; the offer's guide) is read from their own
 * rows at render, never copied into the section.
 */
import { z } from 'zod'
import { landingObjectPathSchema, landingPhotoInputSchema } from './photo'
import { FORM_TEXT_DEFAULTS } from '../forms/form-texts'
import { EXPERIENCE_SECTION_TYPES } from './types/experience'
import { HUB_SECTION_TYPES } from './types/hub'

// ─── Shared field builders ───────────────────────────────────────────────────

const eyebrowField = z.string().max(60).nullable().meta({ title: 'Eyebrow', description: 'Small line above the heading (optional).' })
const headingField = z.string().max(160).nullable().meta({ title: 'Heading (H2)' })
const subtitleField = z.string().max(400).nullable().meta({ title: 'Subtitle' })
const noPhotos = (type: string) => z.array(z.unknown()).max(0, `${type} takes no section photos`)

/** A text an entry cannot do without. */
const requiredText = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label}: at most ${max} characters`)

/** A text that may stay empty — then it is not drawn. Absent in stored JSON = null. */
const optionalText = (max: number, meta?: { title?: string; description?: string }) =>
  z.string().trim().max(max, `At most ${max} characters`).nullable().default(null).meta(meta ?? {})

/** An optional photo of an entry. */
const optionalPhoto = (title: string) => landingPhotoInputSchema.nullable().default(null).meta({ title })
/** An entry's photo list (design pass 4); absent in stored JSON = none. */
const photoList = (max: number, title: string, description: string) =>
  z.array(landingPhotoInputSchema).max(max, `At most ${max} photos`).default([]).meta({ title, description })

const TRIP_CARD_PHOTOS_MAX = 8
const TRIP_CARD_DETAILS_MAX = 4
const SPECIES_PHOTOS_MAX = 8

/** A link target the page may use: a site path, an anchor on the page, or an https URL (the CTA rule of landing_pages). */
const LINK_TARGET = /^(\/(?!\/)\S*|#[A-Za-z0-9_-]+|https:\/\/\S+)$/
const optionalLink = (title: string) =>
  z.string().trim().max(300).regex(LINK_TARGET, 'A site path (/iceland), an anchor (#zapytanie) or an https:// link')
    .nullable().default(null).meta({ title, description: 'Empty = no link.' })

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A pointer at an active guide (`guides.id`). The save checks it exists and is active (src/actions/landing.ts). */
const guideRef = z.string().regex(UUID, 'Pick a guide from the list').meta({ title: 'Guide', 'x-widget': 'guide-ref' })
/** A pointer at a guide that may stay empty (the migration leaves it empty, tj P4). The save checks a set one. */
const optionalGuideRef = (description: string, title = 'Guide') =>
  z.string().regex(UUID, 'Pick a guide from the list').nullable().default(null)
    .meta({ title, description, 'x-widget': 'guide-ref' })
/** A pointer at an active offer (`experience_pages.id`); empty = not set yet. */
const optionalOfferRef = (description: string) =>
  z.string().regex(UUID, 'Pick an offer from the list').nullable().default(null)
    .meta({ title: 'Offer', description, 'x-widget': 'offer-ref' })

/** The currencies a price on a page can be in. */
const LANDING_CURRENCIES = ['USD', 'EUR', 'ISK', 'GBP', 'NOK', 'SEK', 'NZD'] as const
const currencyField = z.enum(LANDING_CURRENCIES).default('USD').meta({ title: 'Currency' })
const optionalCents = (title: string) =>
  z.number().int('Whole cents').min(0).max(100_000_000).nullable().default(null)
    .meta({ title, description: 'In cents: 100000 = 1,000.00. Empty = not shown.' })

const MONTH = z.number().int().min(1, 'A month is 1–12').max(12, 'A month is 1–12')

// ─── rich_text (FA-7.01) ─────────────────────────────────────────────────────

const RICH_TEXT_PHOTOS_MAX = 8

export const richTextSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  subtitle: subtitleField,
  // Empty fields arrive as null (nonEmpty): a rich_text section without a body has nothing to show.
  body: z.string({ error: 'The text is required' }).min(1, 'The text is required').max(10000).meta({
    title: 'Text',
    description: 'Markdown: **bold**, *italic*, [link](/path), lists. No HTML, no images.',
    'x-widget': 'markdown',
  }),
  // Design pass 10 (tj 2026-12-08): "About this trip" may carry photos — a row under the text that
  // opens the lightbox. Empty = no row (day-trips, salmon-day).
  photos: photoList(RICH_TEXT_PHOTOS_MAX, 'Photos', 'A row under the text; a click opens them in the lightbox. Empty = no photos.'),
  items: z.array(z.unknown()).max(0, 'rich_text takes no items'),
})
export type RichTextData = z.output<typeof richTextSchema>

// ─── offer_summary — the price box; its three points are in code (offer-summary-section.tsx) ─

export const offerSummarySchema = z.object({
  photos: noPhotos('offer_summary'),
  items: z.array(z.object({
    facts: z.array(requiredText('Fact', 60)).max(8).meta({ title: 'Facts', description: 'Short chips under the hero: region, length, group, season.' }),
    price_from_cents: optionalCents('Price from').meta({ title: 'Price from', description: 'In cents: 100000 = 1,000.00. The page writes “From” itself. Empty = “Price on request”.' }),
    currency: currencyField,
    price_unit: optionalText(40, { title: 'Price unit', description: 'After the price, e.g. "/ 2 anglers".' }),
    cta_note: optionalText(140, { title: 'Line under the button' }),
    footnote: optionalText(160, { title: 'Footnote', description: 'Under the sidebar box.' }),
  })).max(1).meta({ title: 'Summary', description: 'The button in the sidebar is the page’s CTA (page settings).' }),
})
export type OfferSummaryData = z.output<typeof offerSummarySchema>

// ─── trip_cards — "What kind of day?", "Want more than one day?" ─────────────

export const tripCardsSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  subtitle: subtitleField,
  photos: noPhotos('trip_cards'),
  items: z.array(z.object({
    title: requiredText('Title', 90),
    text: optionalText(300, { title: 'Description' }),
    photo: optionalPhoto('Photo'),
    tags: z.array(requiredText('Tag', 30)).max(2).meta({ title: 'Tags on the photo' }),
    species: optionalText(120, { title: 'Species line' }),
    price_from_cents: optionalCents('Price from'),
    currency: currencyField,
    price_unit: optionalText(40, { title: 'Price unit', description: 'e.g. "/ 2 anglers".' }),
    guide_id: optionalGuideRef('“Planned by <first name>” under the card’s title (design pass 3). Empty = no line.', 'Planned by'),
    offer_id: optionalOfferRef('Whose offer the card’s button picks in the inquiry form.'),
    link_href: optionalLink('Link (when the card has no offer)'),
    cta_label: optionalText(30, { title: 'Button label', description: 'e.g. "Check dates". Empty = no button.' }),
    // Design pass 4: the card's pop-up (a click on its photo or name) — its gallery, up to four points
    // and a button that opens the inquiry with the card's offer picked. No photos and no points = no pop-up.
    photos: photoList(TRIP_CARD_PHOTOS_MAX, 'Pop-up gallery', 'Photos in the card’s pop-up; a click opens them in the lightbox. The card’s own photo stays the one above.'),
    details: z.array(z.object({
      label: requiredText('Label', 40),
      text: requiredText('Text', 300),
    })).max(TRIP_CARD_DETAILS_MAX).default([]).meta({
      title: 'Pop-up points',
      description: 'Up to four, e.g. “The water”, “What you catch”, “A typical day”, “Who it suits”.',
    }),
    ask_label: optionalText(30, { title: 'Pop-up button', description: 'e.g. “Ask about this day”: opens the inquiry with this card’s offer picked. Empty = no button.' }),
  })).min(1, 'Add at least one card').max(6),
})
export type TripCardsData = z.output<typeof tripCardsSchema>

// ─── fact_grid — "At a glance" ───────────────────────────────────────────────

/** The icons a fact can carry (design pass 5). */
export const FACT_ICONS = ['pin', 'clock', 'group', 'rod', 'language', 'level', 'calendar', 'fish'] as const

export const factGridSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  photos: noPhotos('fact_grid'),
  items: z.array(z.object({
    label: requiredText('Label', 40),
    value: optionalText(200, { title: 'Value', description: 'Empty = the fact is not shown.' }),
    // Design pass 5: an icon from a list (never free SVG), drawn in orange on the cream 3D card.
    icon: z.enum(FACT_ICONS).nullable().default(null).meta({ title: 'Icon', description: 'Empty = no icon.' }),
  })).min(1, 'Add at least one fact').max(12),
})
export type FactGridData = z.output<typeof factGridSchema>

// ─── species_cards — "What you fish for" ─────────────────────────────────────

export const speciesCardsSchema = z.object({
  heading: headingField,
  photos: noPhotos('species_cards'),
  items: z.array(z.object({
    name: requiredText('Name', 60),
    season: optionalText(40, { title: 'Season', description: 'e.g. "Apr – Oct".' }),
    text: optionalText(300, { title: 'Text' }),
    // Design pass 4: a list instead of one photo — the first is the card's, a click opens them all.
    photos: photoList(SPECIES_PHOTOS_MAX, 'Photos', 'The first is on the card; a click opens them all in the lightbox.'),
  })).min(1, 'Add at least one species').max(8),
})
export type SpeciesCardsData = z.output<typeof speciesCardsSchema>

// ─── guide_portraits — "Your guides" ─────────────────────────────────────────

export const guidePortraitsSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField.meta({ title: 'Heading (H2)', description: 'Empty = "Your guide" with one guide, "Your guides" with more.' }),
  subtitle: subtitleField,
  body: z.string().max(1000).nullable().meta({ title: 'Note under the guides', description: 'Plain text.' }),
  photos: noPhotos('guide_portraits'),
  items: guidePortraitItems(0),
})
export type GuidePortraitsData = z.output<typeof guidePortraitsSchema>

/**
 * tj 2026-12-15 (from FA-7.15): an empty guide list is valid content and draws nothing, without an
 * error log — on an `experience` page it shows the offer's guides at render (FA-A.33). On a `page`
 * page the panel still asks for at least one guide: this is the schema `sectionSchema(type, 'page')`
 * gives the panel there.
 */
const guidePortraitsPageSchema = guidePortraitsSchema.extend({ items: guidePortraitItems(1) })

function guidePortraitItems(min: 0 | 1) {
  const items = z.array(z.object({
    guide_id: guideRef,
    // FA-7.25: a profile named after a company ("Lapland Fishing") has no first name of its own.
    name: optionalText(40, { title: 'Name on the page', description: 'First name only. Empty = the first word of the name in the profile; fill it in when the profile carries a company name.' }),
  }))
  return (min === 1 ? items.min(1, 'Add at least one guide') : items).max(8).meta({
    title: 'Guides',
    description: 'First name, photo and base come from the guide’s profile; the waters line from the page’s waters (Waters on the map).'
      + (min === 1 ? '' : ' On an offer’s page an empty list shows the offer’s guides.'),
  })
}

// ─── timeline — "The day" ────────────────────────────────────────────────────

export const timelineSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  photos: noPhotos('timeline'),
  items: z.array(z.object({
    time: optionalText(20, { title: 'Time', description: 'e.g. "~1 hour". Empty = no time shown.' }),
    title: requiredText('Title', 90),
    text: optionalText(300, { title: 'Text' }),
  })).min(1, 'Add at least one step').max(12),
})
export type TimelineData = z.output<typeof timelineSchema>

// ─── checklist — "What to bring" ─────────────────────────────────────────────

export const checklistSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  photos: noPhotos('checklist'),
  items: z.array(requiredText('Line', 160)).min(1, 'Add at least one line').max(20).meta({ title: 'Lines' }),
})
export type ChecklistData = z.output<typeof checklistSchema>

// ─── included — "Included / Not included" ────────────────────────────────────

export const includedSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  photos: noPhotos('included'),
  items: z.array(z.object({
    kind: z.enum(['included', 'not_included']).meta({ title: 'List' }),
    text: requiredText('Text', 200),
  })).min(1, 'Add at least one line').max(20).meta({ title: 'Lines' }),
})
export type IncludedData = z.output<typeof includedSchema>

// ─── step_cards — "How booking works" ────────────────────────────────────────

export const stepCardsSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  photos: noPhotos('step_cards'),
  items: z.array(z.object({
    title: requiredText('Title', 90),
    text: optionalText(400, { title: 'Text' }),
    label: optionalText(30, { title: 'Time label', description: 'A small tag, e.g. "24 h".' }),
  })).min(1, 'Add at least one step').max(4, 'At most four steps'),
})
export type StepCardsData = z.output<typeof stepCardsSchema>

// ─── price_list — "Price" ────────────────────────────────────────────────────

/** The icons a price part card can carry (design pass 8): a choice from a list, never free SVG. */
export const PRICE_ICONS = ['guide', 'transport', 'licence', 'separate', 'deposit', 'gear', 'group'] as const

export const priceListSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  subtitle: subtitleField,
  // The card look's line under the main price (design pass 8), e.g. "Exact price in your offer once the
  // guide confirms the date". Empty = no line.
  body: z.string().max(200).nullable().meta({ title: 'Note under the main price (card look)', description: 'Shown in the card look only. Empty = no note.' }),
  photos: noPhotos('price_list'),
  items: z.array(z.object({
    label: requiredText('Label', 90),
    from_prefix: z.boolean().default(false).meta({ title: 'Say "from" before the amount' }),
    amount_cents: optionalCents('Amount'),
    amount_to_cents: optionalCents('Up to (for a range)'),
    currency: currencyField,
    // The card look (design pass 8; design pass 2, tj 2026-12-09: a main card needs no amount, any
    // number of part cards): which card the row is, and what that card says.
    card: z.enum(['main', 'part']).nullable().default(null).meta({ title: 'In the card look', description: 'main = the big price card (the first one marked main); part = a small card under it, as many as you add. Empty = the list only. In a card, an empty field is not shown.' }),
    unit: optionalText(60, { title: 'What the price is for (card look)', description: 'e.g. "per group, per day" or "per rod, per day". Empty = not shown.' }),
    text: optionalText(200, { title: 'Text (card look)', description: 'A part card\'s line, e.g. what the licence covers. Empty = not shown.' }),
    icon: z.enum(PRICE_ICONS).nullable().default(null).meta({ title: 'Icon (card look)', description: 'On the main card or a part card. Empty = no icon.' }),
  })).min(1, 'Add at least one row').max(12).meta({ title: 'Rows', description: 'In the list look, a row without an amount is not shown. In the card look, a part card shows without an amount too.' }),
})
export type PriceListData = z.output<typeof priceListSchema>

// ─── testimonial — "What anglers said" ───────────────────────────────────────

export const testimonialSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  photos: noPhotos('testimonial'),
  items: z.array(z.unknown()).max(0, 'testimonial takes no items'),
}).meta({ description: 'Shows the active testimonial for this hub’s country (Testimonials in the admin). None = the section is not drawn.' })
export type TestimonialSectionData = z.output<typeof testimonialSchema>

// ─── hub season calendar — the month picker's data, one per hub (tj 2026-12-13) ─
// Stored in `hub_season_calendars` and edited once in /admin/hubs/<slug>; every `where_when` section
// of the hub's pages draws it. The fields are the ones `where_when` held until then.

export const hubSeasonCalendarSchema = z.object({
  months: z.array(z.object({
    month: MONTH.meta({ title: 'Month (1–12)' }),
    note: optionalText(200, { title: 'Note for the month' }),
    link_label: optionalText(40, { title: 'Link label' }),
    link_href: optionalLink('Link'),
  })).max(12).meta({ title: 'Months to pick from', description: 'In the order shown.' }),
  species: z.array(z.object({
    name: requiredText('Name', 60),
    photo: optionalPhoto('Photo'),
    best_months: z.array(MONTH).max(12).meta({ title: 'Best months (1–12)' }),
    good_months: z.array(MONTH).max(12).meta({ title: 'Good months (1–12)', description: 'Months in neither list show "Out of season".' }),
    notes: z.array(z.object({ month: MONTH.meta({ title: 'Month (1–12)' }), text: requiredText('Note', 120) })).max(12).meta({ title: 'Notes per month' }),
  })).max(8).meta({ title: 'Species tiles', description: 'A species without a photo is not shown. The names are also the species the hub\'s forms offer when a page has no “What you fish for” cards.' }),
})
export type HubSeasonCalendar = z.output<typeof hubSeasonCalendarSchema>

/** The panel's form for the hub calendar: the schema as plain JSON (see sectionFormSchema). */
export function hubSeasonCalendarFormSchema(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(z.toJSONSchema(hubSeasonCalendarSchema, { io: 'input', unrepresentable: 'any' }))) as Record<string, unknown>
}

// ─── where_when — info cards + the hub's month picker ────────────────────────
// The months and species are the hub's calendar (above); the section keeps its own heading, info
// cards and the month the picker opens on.

export const whereWhenSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  subtitle: subtitleField,
  photos: noPhotos('where_when'),
  items: z.array(z.object({
    info: z.array(z.object({
      icon: z.enum(['pin', 'not_covered', 'calendar']).meta({ title: 'Icon' }),
      title: requiredText('Title', 60),
      text: optionalText(200, { title: 'Text' }),
    })).max(4).meta({ title: 'Info cards' }),
    initial_month: MONTH.nullable().default(null).meta({ title: 'Month picked when the page opens', description: 'One of the hub calendar\'s months; empty = the first.' }),
  })).max(1).meta({ title: 'Content' }),
})
export type WhereWhenData = z.output<typeof whereWhenSchema>

// ─── faq ─────────────────────────────────────────────────────────────────────

export const faqSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  subtitle: subtitleField,
  photos: noPhotos('faq'),
  items: z.array(z.object({
    question: requiredText('Question', 200),
    answer: requiredText('Answer', 2000),
  })).min(1, 'Add at least one question').max(20).meta({ title: 'Questions' }),
})
export type FaqData = z.output<typeof faqSchema>

// ─── form_texts — a form section's question texts (design pass 2, batch 10) ──
// `landing_sections.form_texts`: plan_form, suggestion and inquiry_form declare it; every other type
// does not, so it is not shown for them and saves as {}. Empty = the default (lib/forms/form-texts).

const formText = (title: string, fallback: string, max = 160) =>
  optionalText(max, { title, description: `Empty = “${fallback}”.` })

const formTextsSchema = z.object({
  wading_question: formText('Wading question', FORM_TEXT_DEFAULTS.wading_question),
  wading_easy: formText('Wading — option 1', FORM_TEXT_DEFAULTS.wading_easy, 80),
  wading_easy_note: formText('Wading — option 1, line under it', FORM_TEXT_DEFAULTS.wading_easy_note, 120),
  wading_some: formText('Wading — option 2', FORM_TEXT_DEFAULTS.wading_some, 80),
  wading_deep: formText('Wading — option 3', FORM_TEXT_DEFAULTS.wading_deep, 80),
  wading_note_link: formText('Link that opens the note field', FORM_TEXT_DEFAULTS.wading_note_link, 80),
  wading_note_label: formText('Note field label', FORM_TEXT_DEFAULTS.wading_note_label),
  species_question: formText('Species question', FORM_TEXT_DEFAULTS.species_question),
  species_any: formText('Species — “no preference” option', FORM_TEXT_DEFAULTS.species_any, 80),
}).default({
  wading_question: null, wading_easy: null, wading_easy_note: null, wading_some: null, wading_deep: null,
  wading_note_link: null, wading_note_label: null, species_question: null, species_any: null,
}).meta({
  title: 'Form texts',
  description: 'The Details step\'s questions on wading and species. The species themselves come from this page\'s “What you fish for”, else from the hub\'s season calendar.',
})

// ─── inquiry_form — the offer choice over the v2 inquiry form ────────────────

export const inquiryFormSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  subtitle: subtitleField,
  photos: noPhotos('inquiry_form'),
  form_texts: formTextsSchema,
  items: z.array(z.object({
    label: requiredText('Label', 40),
    offer_id: optionalOfferRef('Optional. Set = an inquiry for this option is pinned to this offer at once. Empty (or an offer no longer active) = the option is still shown; the inquiry comes in with no offer and FA assigns one in /admin/inquiries.'),
  })).max(6).meta({
    title: 'Options to choose from',
    description: 'Labels the visitor picks from (“Classic”, “Big fish”…); the inquiry records the picked option. No options = the form asks no choice. The form is shown whenever the section is on.',
  }),
})
export type InquiryFormData = z.output<typeof inquiryFormSchema>

// ─── salmon_weeks — "The salmon season" (FA-7.06, tj 2026-12-08) ─────────────
// The month grid's species carry the same fields, titles and meaning as the hub calendar's species
// (best_months, good_months; a month in neither list is closed), so a season is entered the same way
// on every page. The weeks show the season and a "from" price — never availability (PAGES.md rule 2).

export const salmonWeeksSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  subtitle: subtitleField,
  photos: noPhotos('salmon_weeks'),
  items: z.array(z.object({
    species: z.array(z.object({
      name: requiredText('Name', 60),
      best_months: z.array(MONTH).max(12).meta({ title: 'Best months (1–12)' }),
      good_months: z.array(MONTH).max(12).meta({ title: 'Good months (1–12)', description: 'Months in neither list show "Closed".' }),
    })).max(8).meta({ title: 'Season by month', description: 'One row of the month grid per species. None = no grid.' }),
    weeks: z.array(z.object({
      label: requiredText('Week', 40).meta({ title: 'Week', description: 'As the guide names it, e.g. "1–7 Jul".' }),
      price_from_cents: optionalCents('Price from'),
      // EUR, not the shared USD default: the salmon season is priced in EUR (tj 2026-12-08, decision 3).
      currency: z.enum(LANDING_CURRENCIES).default('EUR').meta({ title: 'Currency' }),
      note: optionalText(160, { title: 'Note', description: 'e.g. "Peak week". Empty = no note.' }),
    })).max(26).meta({ title: 'Weeks', 'x-widget': 'hidden', description: 'Not shown on the page or in the panel since design pass 8 (tj 2026-12-08); the stored weeks are kept.' }),
  })).max(1).meta({ title: 'Content' }),
})
export type SalmonWeeksData = z.output<typeof salmonWeeksSchema>

// ─── FA-7.08 types (/iceland/multi-day, reusable on any hub) ─────────────────


// ─── icon_cards — "One guide, start to finish" ───────────────────────────────

/** The icons a card can carry (STYLE §5 "card with icon"): a choice from a list, never free SVG. */
const CARD_ICONS = ['person', 'water', 'calendar'] as const

export const iconCardsSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  subtitle: subtitleField,
  photos: noPhotos('icon_cards'),
  items: z.array(z.object({
    icon: z.enum(CARD_ICONS).meta({ title: 'Icon' }),
    title: requiredText('Title', 90),
    text: optionalText(400, { title: 'Text' }),
  })).min(1, 'Add at least one card').max(4, 'At most four cards'),
})
export type IconCardsData = z.output<typeof iconCardsSchema>

// ─── sample_plans — "Trips from this season" (slider with filters) ──────────

/** The kinds a plan is filtered by. Their labels on the page are fields (`filters`). */
const PLAN_KINDS = ['lodge', 'mixed', 'salmon'] as const
export type PlanKind = (typeof PLAN_KINDS)[number]

// Title first: the panel names a list entry by its first text field (an id would head it otherwise).
const planSchema = z.object({
  title: requiredText('Title', 120),
  guide_id: optionalGuideRef('Who planned it — every plan is a guide’s offer (PAGES.md rule 1). Empty = the plan is not shown.'),
  kind: z.enum(PLAN_KINDS).meta({ title: 'Kind', description: 'The filter it shows under.' }),
  photo: optionalPhoto('Photo'),
  days: z.number().int().min(1).max(60).nullable().default(null).meta({ title: 'Fishing days', description: 'Empty = not shown.' }),
  nights: z.number().int().min(0).max(60).nullable().default(null).meta({ title: 'Nights', description: 'Empty = not shown.' }),
  base_label: optionalText(40, { title: 'Stay line', description: 'Shown next to the days when there is no number of nights, e.g. "hotels", "own base".' }),
  lines: z.array(z.object({
    label: requiredText('Label', 30),
    text: requiredText('Text', 200),
  })).max(6).meta({ title: 'Plan lines', description: 'e.g. Base / Food / Fishing.' }),
  price_from_cents: optionalCents('Price from'),
  // tj 2026-12-08: a new plan starts in EUR (the shared field's default is USD for the other sections).
  currency: z.enum(LANDING_CURRENCIES).default('EUR').meta({ title: 'Currency' }),
  offer_id: optionalOfferRef('The guide’s offer “A plan like this” files the inquiry against. Empty = an inquiry without an offer, the plan named in it.'),
  // Design pass 9: the plan's full offer as a PDF in the `landing` bucket, opened from the slide's
  // "See details" in a pop-up. Empty = no "See details" on the slide.
  offer_pdf: landingObjectPathSchema.nullable().default(null).meta({ title: 'Offer PDF', description: 'The plan’s full offer. Opens in a pop-up from the slide. Empty = no “See details” button.', 'x-widget': 'pdf' }),
  visible: z.boolean().default(true).meta({ title: 'Shown on the page' }),
})

export const samplePlansSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  subtitle: subtitleField,
  photos: noPhotos('sample_plans'),
  items: z.array(z.object({
    all_label: requiredText('“All” filter label', 30),
    filters: z.array(z.object({
      kind: z.enum(PLAN_KINDS).meta({ title: 'Kind' }),
      label: requiredText('Filter label', 40),
      tag: requiredText('Tag on the photo', 20),
    })).max(PLAN_KINDS.length).meta({ title: 'Filters', description: 'In the order shown. A filter with no plan shown is not drawn.' }),
    planned_by_label: optionalText(30, { title: '“Planned by” label' }),
    plan_heading: optionalText(40, { title: 'Heading over the plan lines', description: 'e.g. "The plan".' }),
    days_label: optionalText(30, { title: 'Days unit', description: 'After the number, e.g. "fishing days".' }),
    nights_label: optionalText(30, { title: 'Nights unit', description: 'After the number, e.g. "nights".' }),
    counter_label: optionalText(40, { title: 'Counter on the photo', description: '{n} and {total} are replaced, e.g. "Option {n} of {total}". Empty = none.' }),
    price_prefix: optionalText(20, { title: 'Before the price', description: 'e.g. "from".' }),
    price_note: optionalText(140, { title: 'After the price', description: 'e.g. "per person · an example from a real trip".' }),
    plan_cta_label: optionalText(30, { title: 'Button on a plan', description: 'Goes to the form with the plan picked. Empty = no button.' }),
    own_trip_label: optionalText(40, { title: 'Link under the slider', description: 'e.g. "Or build your own trip →".' }),
    own_trip_href: optionalLink('Its link'),
    plans: z.array(planSchema).max(12).meta({ title: 'Plans', description: 'In the order shown.' }),
  })).max(1).meta({ title: 'Content' }),
})
export type SamplePlansData = z.output<typeof samplePlansSchema>

// ─── photo_split — "Where you stay" ──────────────────────────────────────────

export const photoSplitSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  body: z.string().max(1000).nullable().meta({ title: 'Text under the list', description: 'Plain text.' }),
  photos: noPhotos('photo_split'),
  items: z.array(z.object({
    points: z.array(z.object({
      title: requiredText('Title', 80),
      text: optionalText(300, { title: 'Text' }),
    })).max(5).meta({ title: 'Numbered points' }),
    photo: optionalPhoto('Photo'),
    card_title: optionalText(60, { title: 'Card: title', description: 'No property names (PAGES.md §4).' }),
    card_meta: optionalText(80, { title: 'Card: line under the title' }),
    card_badge: optionalText(30, { title: 'Card: badge', description: 'e.g. "In an offer".' }),
    card_rows: z.array(z.object({
      label: requiredText('Label', 60),
      value: optionalText(40, { title: 'Value (text)', description: 'Used when there is no amount.' }),
      amount_cents: optionalCents('Value (amount)'),
      currency: currencyField,
      approx: z.boolean().default(false).meta({ title: 'Approximate (~)' }),
    })).max(5).meta({ title: 'Card: rows', description: 'A row with neither a text nor an amount is not shown.' }),
    note_title: optionalText(60, { title: 'Second card: line', description: 'e.g. "Price shown in your offer".' }),
    note_text: optionalText(100, { title: 'Second card: small line' }),
  })).max(1).meta({ title: 'Content' }),
})
export type PhotoSplitData = z.output<typeof photoSplitSchema>

// ─── plan_form — "Plan your trip" (an inquiry without an offer) ──────────────

export const planFormSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  subtitle: subtitleField,
  body: z.string().max(600).nullable().meta({ title: 'Note under the form', description: 'Plain text, e.g. who the trip agreement is with.' }),
  photos: noPhotos('plan_form'),
  form_texts: formTextsSchema,
  items: z.array(z.unknown()).max(0, 'plan_form takes no items'),
})
export type PlanFormData = z.output<typeof planFormSchema>

// ─── FA-7.07 types (/iceland/trips, reusable on any hub) ─────────────────────

// ─── suggestion — "Not sure which trip?" + the short "Get my suggestion" form ─

/** The icons a benefit line can carry (the mockup's three): a choice from a list, never free SVG. */
const SUGGESTION_ICONS = ['clock', 'list', 'check'] as const

export const suggestionSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  subtitle: subtitleField,
  body: z.string().max(600).nullable().meta({ title: 'Note under the form', description: 'Plain text, e.g. who the trip agreement is with.' }),
  photos: noPhotos('suggestion'),
  form_texts: formTextsSchema,
  items: z.array(z.object({
    button_label: requiredText('Button label', 40),
    button_note: optionalText(60, { title: 'Line next to the button', description: 'e.g. "4 questions · about a minute".' }),
    benefits: z.array(z.object({
      icon: z.enum(SUGGESTION_ICONS).meta({ title: 'Icon' }),
      title: requiredText('Title', 60),
      text: optionalText(160, { title: 'Text' }),
    })).max(4).meta({ title: 'Benefits', description: 'Beside the text, each with an icon.' }),
  })).min(1, 'The section needs its button').max(1).meta({
    title: 'Content',
    description: 'The button opens the short form (when, how many days, fish or style, experience, anglers, name, e-mail). It files an inquiry with no offer, named by this page; FA replies by hand.',
  }),
})
export type SuggestionData = z.output<typeof suggestionSchema>

// ─── cta_band — "Still not sure which trip fits?" ────────────────────────────

export const ctaBandSchema = z.object({
  heading: headingField,
  subtitle: subtitleField,
  photos: noPhotos('cta_band'),
  items: z.array(z.object({
    label: optionalText(40, { title: 'Button label', description: 'Empty = the band is not shown.' }),
    href: optionalLink('Button link'),
  })).max(1).meta({ title: 'Button', description: 'The band is shown only with both a label and a link.' }),
})
export type CtaBandData = z.output<typeof ctaBandSchema>

// ─── blog_cards — "From the journal" ─────────────────────────────────────────

/** A pointer at a published blog post (`blog_posts.id`). The save checks it exists and is published. */
const postRef = z.string().regex(UUID, 'Pick an article from the list').meta({ title: 'Article', 'x-widget': 'post-ref' })

export const blogCardsSchema = z.object({
  eyebrow: eyebrowField,
  heading: headingField,
  subtitle: subtitleField,
  photos: noPhotos('blog_cards'),
  items: z.array(z.object({
    post_id: postRef,
  })).max(6).meta({
    title: 'Articles',
    description: 'Photo, title, description and date come from the article. An article that is not published is not shown; none shown = no section.',
  }),
})
export type BlogCardsData = z.output<typeof blogCardsSchema>

// ─── The registry of types ───────────────────────────────────────────────────

/**
 * `flow`: the section can sit in the page column next to the sidebar (after an `offer_summary`);
 * `full`: it always spans the page and ends that column.
 */
export type SectionWidth = 'flow' | 'full'

/** A section type: its name and hint in the panel, its content schema, its width. Lane slots (types/*.ts) list these too. */
export type SectionType = {
  label: string
  description: string
  /** What the stored content must be to be drawn — on every kind of page. */
  schema: z.ZodType
  width: SectionWidth
  /** A stricter schema the panel applies on `page` pages only (tj 2026-12-15); absent = `schema`. */
  pageSchema?: z.ZodType
}

/** The types every kind of page may use. */
const CORE_SECTION_TYPES: ReadonlyArray<readonly [string, SectionType]> = [
  ['rich_text', { label: 'Text', description: 'Eyebrow, heading and subtitle over a Markdown text.', schema: richTextSchema, width: 'flow' }],
  ['offer_summary', { label: 'Summary + price box', description: 'Chips and ticked lines under the hero; the sidebar with the “from” price and the page’s CTA runs next to the sections after it.', schema: offerSummarySchema, width: 'full' }],
  ['trip_cards', { label: 'Trip cards', description: 'Cards with a photo, tags, price “from” and a button; a card can point at a guide’s offer.', schema: tripCardsSchema, width: 'flow' }],
  ['fact_grid', { label: 'Facts at a glance', description: 'Label + value tiles on grain.', schema: factGridSchema, width: 'flow' }],
  ['species_cards', { label: 'Species cards', description: 'Light cards with a photo, name, season and a line.', schema: speciesCardsSchema, width: 'flow' }],
  ['guide_portraits', { label: 'Guides', description: 'Portraits on grain, picked from the guides’ profiles (first names only).', schema: guidePortraitsSchema, pageSchema: guidePortraitsPageSchema, width: 'flow' }],
  ['timeline', { label: 'Day timeline', description: 'Time, title and text per step, on grain.', schema: timelineSchema, width: 'flow' }],
  ['checklist', { label: 'Checklist', description: 'Ticked lines on grain (“What to bring”).', schema: checklistSchema, width: 'flow' }],
  ['included', { label: 'Included / not included', description: 'Two light cards: ticks and crosses.', schema: includedSchema, width: 'flow' }],
  ['step_cards', { label: 'Steps', description: 'Numbered 3D cards (“How booking works”).', schema: stepCardsSchema, width: 'flow' }],
  ['price_list', { label: 'Price list', description: 'Label + amount rows on grain.', schema: priceListSchema, width: 'flow' }],
  ['testimonial', { label: 'Review', description: 'The active testimonial for this hub’s country; none = nothing drawn.', schema: testimonialSchema, width: 'full' }],
  ['where_when', { label: 'Where and when', description: 'Info cards and the hub’s month picker with species tiles (the calendar is shared by the hub).', schema: whereWhenSchema, width: 'flow' }],
  ['faq', { label: 'FAQ', description: 'Questions and answers, each in its own block.', schema: faqSchema, width: 'full' }],
  ['inquiry_form', { label: 'Inquiry form', description: 'The visitor picks an option, then the inquiry form. An option with an offer pins the inquiry to it; without one the inquiry comes in with no offer.', schema: inquiryFormSchema, width: 'full' }],
  ['salmon_weeks', { label: 'Season + weeks', description: 'A month grid per species (best / in season / closed) and the season’s weeks with a “from” price. No availability.', schema: salmonWeeksSchema, width: 'flow' }],

  ['icon_cards', { label: 'Cards with icons', description: 'Light 3D cards, an icon from a list, a title and a text (“One guide, start to finish”).', schema: iconCardsSchema, width: 'flow' }],
  ['sample_plans', { label: 'Sample plans', description: 'A slider of guides’ example plans with filters (Lodge / Mixed / Salmon); each plan names the guide who planned it.', schema: samplePlansSchema, width: 'full' }],
  ['photo_split', { label: 'Text + photo with cards', description: 'Numbered points beside one photo with floating cards (“Where you stay”).', schema: photoSplitSchema, width: 'full' }],
  ['plan_form', { label: 'Plan-your-trip form', description: 'A short inquiry form with no offer to pick and no budget; a plan picked above is named in it.', schema: planFormSchema, width: 'full' }],

  ['suggestion', { label: 'Get my suggestion', description: 'A block with benefits and a button that opens a short form; it files an inquiry with no offer and FA suggests a trip by hand.', schema: suggestionSchema, width: 'full' }],
  ['cta_band', { label: 'CTA band', description: 'One line, a small text and a button (“Still not sure which trip fits?”). Hidden without a button label and link.', schema: ctaBandSchema, width: 'full' }],
  ['blog_cards', { label: 'Journal articles', description: 'Cards of published blog articles picked from a list (“From the journal”).', schema: blogCardsSchema, width: 'full' }],
]

// A Map, not an object literal: a type such as "constructor" must not resolve to Object.prototype.
// FA-7.11: experience and hub types live in their lanes' own files (types/experience.ts,
// types/hub.ts) and are appended after the core ones, so the lanes never edit this list
// (docs/tasks/_cms-tory.md). Order = the panel's "Add section" order.
const SECTION_TYPES: ReadonlyMap<string, SectionType> = new Map<string, SectionType>([
  ...CORE_SECTION_TYPES,
  ...EXPERIENCE_SECTION_TYPES,
  ...HUB_SECTION_TYPES,
])


/**
 * The content schema the panel applies to a type on a page of `kind` (absent = `page`), or null for a
 * type the code does not know. On `page` pages a type's `pageSchema` applies where it has one.
 */
export function sectionSchema(type: string, kind?: string): z.ZodType | null {
  const def = SECTION_TYPES.get(type)
  if (def == null) return null
  return (kind == null || kind === 'page') && def.pageSchema != null ? def.pageSchema : def.schema
}

/** Whether a type can sit in the column next to the sidebar; null for an unknown type. */
export function sectionWidth(type: string): SectionWidth | null {
  return SECTION_TYPES.get(type)?.width ?? null
}

/** The types the panel offers in "Add section", in registry order. */
export function sectionTypeOptions(): { type: string; label: string; description: string }[] {
  return [...SECTION_TYPES].map(([type, t]) => ({ type, label: t.label, description: t.description }))
}

/** A type's name in the panel; the raw type for one the code does not know. */
export function sectionTypeLabel(type: string): string {
  return SECTION_TYPES.get(type)?.label ?? type
}

/**
 * The JSON Schema the panel's form is generated from — the type's zod schema as JSON (serialisable,
 * so a Server Component hands it to the client form). Input side: defaults are optional.
 */
export function sectionFormSchema(type: string, kind?: string): Record<string, unknown> | null {
  const schema = sectionSchema(type, kind)
  if (schema == null) return null
  // Through JSON text: a Client Component prop must be a plain object, and toJSONSchema's result is
  // not one under the Next server bundle ("Only plain objects can be passed to Client Components").
  return JSON.parse(JSON.stringify(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }))) as Record<string, unknown>
}

/**
 * The ids a section's items point at, wherever they sit: `guide_id` → guides, `offer_id` → offers,
 * `post_id` → blog posts (FA-7.07). Read from the raw JSON (not through a type's schema), so the
 * data layer can collect what to load before anything renders, and the save can check every
 * pointer it is about to store.
 */
export function referencedIds(items: unknown): { guideIds: string[]; offerIds: string[]; postIds: string[] } {
  const guideIds = new Set<string>()
  const offerIds = new Set<string>()
  const postIds = new Set<string>()
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(walk); return }
    if (value == null || typeof value !== 'object') return
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      if (key === 'guide_id' && typeof v === 'string' && UUID.test(v)) guideIds.add(v.toLowerCase())
      else if (key === 'offer_id' && typeof v === 'string' && UUID.test(v)) offerIds.add(v.toLowerCase())
      else if (key === 'post_id' && typeof v === 'string' && UUID.test(v)) postIds.add(v.toLowerCase())
      else walk(v)
    }
  }
  walk(items)
  return { guideIds: [...guideIds], offerIds: [...offerIds], postIds: [...postIds] }
}
