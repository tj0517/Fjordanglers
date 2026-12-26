/**
 * Pages built from sections (FA-7.01) — the shape the data layer hands to the route, and the
 * mapping from `landing_pages` / `landing_sections` rows to it. Pure: no client, no env.
 *
 * Section *content* (`eyebrow` … `items`) is not interpreted here: each section type's zod schema
 * in the registry (src/components/landing/section-registry.tsx) decides what is valid for it.
 * Here a section only carries its common fields and its photos parsed into the shared shape.
 */
import type { Database } from '../../database.types'
import type { Testimonial } from '../../testimonials'
import type { BlogPostSummary } from '../blog/post'
import type { PageWater } from '../map/water'
import { parseLandingPhotos, type LandingPhoto } from './photo'
import type { HubSeasonCalendar } from './section-types'

type PageRow = Database['public']['Tables']['landing_pages']['Row']
/**
 * A section as every read sees it: a row of the `landing_sections_resolved` view (FA-7.11), where a
 * row that points at a shared section already carries that section's content. The view's columns
 * come back typed as nullable (generated types do that for every view); `landingSectionFromRow`
 * narrows them.
 */
type SectionRow = Database['public']['Views']['landing_sections_resolved']['Row']

/**
 * What a page is (FA-7.11, `landing_pages.kind`): `page` — /<hub>/<slug> (the Iceland pages);
 * `hub` — the hub's own page, /<hub>; `experience` — an offer's page, /experiences/<offer slug>.
 */
export const LANDING_PAGE_KINDS = ['page', 'hub', 'experience'] as const
export type LandingPageKind = (typeof LANDING_PAGE_KINDS)[number]

function asKind(value: string): LandingPageKind {
  return (LANDING_PAGE_KINDS as readonly string[]).includes(value) ? (value as LandingPageKind) : 'page'
}

/** The closed background list (CHECK landing_sections_background_valid, STYLE.md §4). */
export const LANDING_BACKGROUNDS = ['cream', 'grain', 'salmon_band'] as const
export type LandingBackground = (typeof LANDING_BACKGROUNDS)[number]

function asBackground(value: string): LandingBackground {
  return (LANDING_BACKGROUNDS as readonly string[]).includes(value) ? (value as LandingBackground) : 'cream'
}

export type LandingSection = {
  id: string
  type: string
  /** The shared section (`landing_shared_sections`) whose content this one draws; null = its own content (FA-7.11). */
  sharedSectionId?: string | null
  position: number
  visible: boolean
  background: LandingBackground
  eyebrow: string | null
  heading: string | null
  subtitle: string | null
  body: string | null
  photos: LandingPhoto[]
  /** Raw JSON — validated by the section type's schema at render. */
  items: unknown
  /** Raw JSON (`form_texts`, design pass 2 batch 10) — a form section's question texts; {} elsewhere. */
  formTexts?: unknown
}

/**
 * A guide a section points at (FA-7.04), as the page may show it: the first name only (PAGES.md rule
 * 3 — the full name never leaves the data layer, so it cannot reach the HTML or the RSC payload),
 * the profile photo and the city as the base line. Only active guides that are not hidden resolve.
 */
export type LandingGuideRef = { id: string; firstName: string; base: string | null; photo: string | null }

/**
 * FA-7.25: the first names a page's "Your guides" gives its own way, by guide id. The profile of a guide
 * who works under a company name starts with the company ("Lapland Fishing"), so the card, "Planned by"
 * and the water cards take the name from here first.
 */
export function guideNamesOnPage(sections: { type: string; items: unknown }[]): Map<string, string> {
  const names = new Map<string, string>()
  for (const section of sections) {
    if (section.type !== 'guide_portraits' || !Array.isArray(section.items)) continue
    for (const item of section.items) {
      if (typeof item !== 'object' || item === null || !('guide_id' in item) || !('name' in item)) continue
      if (typeof item.guide_id !== 'string' || typeof item.name !== 'string' || item.name.trim() === '') continue
      names.set(item.guide_id.toLowerCase(), item.name.trim())
    }
  }
  return names
}

/**
 * An offer (`experience_pages`) a section points at (FA-7.04): what the inquiry form needs to file
 * an inquiry against it, and the first name of its guide — every card says whose offer it is
 * (PAGES.md rule 1). Only active offers resolve; the inquiry API checks that again on submit.
 */
export type LandingOfferRef = {
  id: string
  guideFirstName: string | null
  country: string
  offerMode: 'fixed' | 'custom'
  currency: string
  priceFromCents: number | null
  priceToCents: number | null
  minDays: number
  maxDays: number | null
  maxAnglersPerGuide: number
  responseSlaHours: number
}

/** What the page's sections point at, loaded by the data layer before render. Unresolved ids are absent. */
export type LandingRefs = {
  guides: Record<string, LandingGuideRef>
  offers: Record<string, LandingOfferRef>
  /** The hub's testimonial, read only when the page has a `testimonial` section. */
  testimonial: Testimonial | null
  /**
   * The page's waters on the water map (FA-7.05), in order — read only when the page has a
   * `guide_portraits` section, where the map and the water cards are drawn. Their guides are in `guides`.
   */
  waters: PageWater[]
  /**
   * The published blog posts a `blog_cards` section points at (FA-7.07), by id — read only when the
   * page has such a section. A draft or an unknown id is absent, so its card is not drawn.
   */
  posts?: Record<string, BlogPostSummary>
  /**
   * Design pass 2, batch 10: the species the page's forms offer ("What would you like to catch?") —
   * read only when the page has a form section (lib/landing/form-species). Absent/empty = not asked.
   */
  species?: string[]
  /**
   * The hub's season calendar (tj 2026-12-13, `hub_season_calendars`) — read only when the page has a
   * `where_when` or a form section. Absent/null = the hub has none: `where_when` draws no month picker.
   */
  seasonCalendar?: HubSeasonCalendar | null
}

/**
 * The hero of a page built from sections (design pass 2, batch 7): `gallery` — title over the 1 + 4
 * photo gallery (trip pages); `full_bleed` — the first hero photo across the page with the title on
 * it, as on a country hub (overview pages like /iceland/trips).
 */
export const LANDING_HERO_STYLES = ['gallery', 'full_bleed'] as const
export type LandingHeroStyle = (typeof LANDING_HERO_STYLES)[number]

export const EMPTY_LANDING_REFS: LandingRefs = { guides: {}, offers: {}, testimonial: null, waters: [] }

export type LandingPage = {
  id: string
  /**
   * FA-7.11: decides the address and the photo folder (`landingPagePath`, `landingPhotoFolder`).
   * Absent = `page` — the same rule as `heroStyle` below: the reads always set it.
   */
  kind?: LandingPageKind
  /** The hub the page belongs to — for an experience page, the hub of its offer. */
  hubSlug: string
  /** kind `page` only (`/<hub>/<slug>`); null for hub and experience pages. */
  slug: string | null
  /** kind `experience` only: the offer and its slug, which is the page's address. Absent = none. */
  experienceId?: string | null
  experienceSlug?: string | null
  /** The season calendar the page chose (`season_calendar_id`); null or absent = the hub's default. */
  seasonCalendarId?: string | null
  metaTitle: string
  metaDescription: string
  h1: string
  heroDescription: string | null
  heroGallery: LandingPhoto[]
  cta: { label: string; href: string } | null
  /** FA-7.08: the second hero button (secondary style), e.g. "Book a call"; null = not drawn. */
  cta2?: { label: string; href: string } | null
  /** Where the hero's back button ("← <hub>") leads (design pass 4, `back_href`); null = no button. */
  backHref?: string | null
  /** The hero's look (design pass 2, batch 7, `hero_style`); absent = gallery. */
  heroStyle?: LandingHeroStyle
  visible: boolean
  /** FA-7.24: when true the page is shown as one region card and map area on /trips. */
  showOnTripsMap?: boolean
  updatedAt: string
  /** Ordered by position. The public read holds visible sections only; the admin preview all. */
  sections: LandingSection[]
  /** Guides, offers and the testimonial the sections point at (FA-7.04); empty until the data layer loads them. */
  refs: LandingRefs
}

/** '' and whitespace-only count as empty: an empty field is never rendered (PAGES.md). */
function nonEmpty(value: string | null | undefined): string | null {
  return value == null || value.trim() === '' ? null : value
}

function landingSectionFromRow(row: SectionRow, supabaseUrl: string): LandingSection | null {
  // Every column of a view is typed nullable; these are NOT NULL in landing_sections itself.
  if (row.id == null || row.page_id == null || row.type == null || row.position == null) return null
  return {
    id: row.id,
    type: row.type,
    sharedSectionId: row.shared_section_id,
    position: row.position,
    visible: row.visible ?? false,
    background: asBackground(row.background ?? 'cream'),
    eyebrow: nonEmpty(row.eyebrow),
    heading: nonEmpty(row.heading),
    subtitle: nonEmpty(row.subtitle),
    body: nonEmpty(row.body),
    photos: parseLandingPhotos(row.photos ?? [], supabaseUrl, `section ${row.id}`),
    items: row.items ?? [],
    formTexts: row.form_texts ?? {},
  }
}

/** Newer columns may be absent from a row built by hand (tests); absent = a `page` with no offer, no calendar choice and no location. */
type PageRowInput = Omit<PageRow, 'kind' | 'experience_id' | 'season_calendar_id' | 'location' | 'first_published_at' | 'show_on_trips_map'> &
  Partial<Pick<PageRow, 'kind' | 'experience_id' | 'season_calendar_id' | 'location' | 'show_on_trips_map'>>

/**
 * The page row with its sections. `experienceSlug` is the offer's slug for an experience page (the
 * read joins it); null for the other kinds.
 */
export function landingPageFromRows(page: PageRowInput, sections: SectionRow[], supabaseUrl: string, experienceSlug: string | null = null): LandingPage {
  const label = nonEmpty(page.cta_label)
  const href = nonEmpty(page.cta_href)
  const label2 = nonEmpty(page.cta2_label)
  const href2 = nonEmpty(page.cta2_href)
  const kind = asKind(page.kind ?? 'page')
  return {
    id: page.id,
    kind,
    hubSlug: page.hub_slug,
    slug: page.slug,
    experienceId: page.experience_id ?? null,
    experienceSlug,
    seasonCalendarId: page.season_calendar_id ?? null,
    metaTitle: page.meta_title,
    metaDescription: page.meta_description,
    h1: page.h1,
    heroDescription: nonEmpty(page.hero_description),
    heroGallery: parseLandingPhotos(page.hero_gallery, supabaseUrl, `page ${page.id} hero`),
    cta: label != null && href != null ? { label, href } : null,
    cta2: label2 != null && href2 != null ? { label: label2, href: href2 } : null,
    backHref: nonEmpty(page.back_href),
    heroStyle: page.hero_style === 'full_bleed' ? 'full_bleed' : 'gallery',
    visible: page.visible,
    showOnTripsMap: page.show_on_trips_map ?? false,
    updatedAt: page.updated_at,
    sections: sections
      .filter(s => s.page_id === page.id)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map(s => landingSectionFromRow(s, supabaseUrl))
      .filter(s => s != null),
    refs: EMPTY_LANDING_REFS,
  }
}

// ─── FA-7.11: the address and the photo folder of a page, by kind (docs/tasks/_cms-tory.md) ──────

/** What a page's address is built from; a `LandingPage` is one. `kind` absent = `page`. */
export type LandingPageAddress = {
  kind?: LandingPageKind
  hubSlug: string
  slug: string | null
  experienceSlug?: string | null
}

/**
 * The public path of a page: `page` → /<hub>/<slug>, `hub` → /<hub>, `experience` →
 * /experiences/<offer slug>. The one place an address is built — the sitemap, cache refresh, JSON-LD,
 * preview, cards and guide profiles all ask here. Null when the address cannot be built: a `page`
 * without a slug (CHECK landing_pages_kind_shape forbids it) or an experience page whose offer slug
 * the read did not load — such a page is not linked.
 */
export function landingPagePath(page: { kind: 'page'; hubSlug: string; slug: string }): string
export function landingPagePath(page: LandingPageAddress): string | null
export function landingPagePath(page: LandingPageAddress): string | null {
  switch (page.kind ?? 'page') {
    case 'page': return page.slug == null ? null : `/${page.hubSlug}/${page.slug}`
    case 'hub': return `/${page.hubSlug}`
    case 'experience': return page.experienceSlug == null ? null : `/experiences/${page.experienceSlug}`
  }
}

/**
 * The folder of a page's photos in the `landing` bucket — the per-page library (O-41), by kind:
 * `page` → <hub>/<slug>/, `hub` → <hub>/_hub/, `experience` → experience/<offer id>/. A slug cannot
 * start with `_`, so `_hub` is never a page's folder. Null when the row breaks its kind's shape.
 */
export function landingPhotoFolder(page: { kind?: LandingPageKind; hubSlug: string; slug: string | null; experienceId?: string | null }): string | null {
  switch (page.kind ?? 'page') {
    case 'page': return page.slug == null ? null : `${page.hubSlug}/${page.slug}/`
    case 'hub': return `${page.hubSlug}/_hub/`
    case 'experience': return page.experienceId == null ? null : `experience/${page.experienceId}/`
  }
}

/** A `landing_pages` row (or part of one) as the address / folder functions take it. */
export function landingPageAddressOf(row: { kind: string; hub_slug: string; slug: string | null; experience_id: string | null }): { kind: LandingPageKind; hubSlug: string; slug: string | null; experienceId: string | null } {
  return { kind: asKind(row.kind), hubSlug: row.hub_slug, slug: row.slug, experienceId: row.experience_id }
}

/** The folder of a shared section's photos in the `landing` bucket (FA-7.11 contract). */
export function sharedSectionPhotoFolder(sharedSectionId: string): string {
  return `shared/${sharedSectionId}/`
}
