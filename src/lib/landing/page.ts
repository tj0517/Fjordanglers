/**
 * Pages built from sections (FA-7.01) — the shape the data layer hands to the route, and the
 * mapping from `landing_pages` / `landing_sections` rows to it. Pure: no client, no env.
 *
 * Section *content* (`eyebrow` … `items`) is not interpreted here: each section type's zod schema
 * in the registry (src/components/landing/section-registry.tsx) decides what is valid for it.
 * Here a section only carries its common fields and its photos parsed into the shared shape.
 */
import type { Database } from '@/lib/supabase/database.types'
import { parseLandingPhotos, type LandingPhoto } from './photo'

type PageRow = Database['public']['Tables']['landing_pages']['Row']
type SectionRow = Database['public']['Tables']['landing_sections']['Row']

/** The closed background list (CHECK landing_sections_background_valid, STYLE.md §4). */
export const LANDING_BACKGROUNDS = ['cream', 'grain', 'salmon_band'] as const
export type LandingBackground = (typeof LANDING_BACKGROUNDS)[number]

function asBackground(value: string): LandingBackground {
  return (LANDING_BACKGROUNDS as readonly string[]).includes(value) ? (value as LandingBackground) : 'cream'
}

export type LandingSection = {
  id: string
  type: string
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
}

export type LandingPage = {
  id: string
  hubSlug: string
  slug: string
  metaTitle: string
  metaDescription: string
  h1: string
  heroDescription: string | null
  heroGallery: LandingPhoto[]
  cta: { label: string; href: string } | null
  visible: boolean
  updatedAt: string
  /** Ordered by position. The public read holds visible sections only; the admin preview all. */
  sections: LandingSection[]
}

/** '' and whitespace-only count as empty: an empty field is never rendered (PAGES.md). */
export function nonEmpty(value: string | null | undefined): string | null {
  return value == null || value.trim() === '' ? null : value
}

export function landingSectionFromRow(row: SectionRow, supabaseUrl: string): LandingSection {
  return {
    id: row.id,
    type: row.type,
    position: row.position,
    visible: row.visible,
    background: asBackground(row.background),
    eyebrow: nonEmpty(row.eyebrow),
    heading: nonEmpty(row.heading),
    subtitle: nonEmpty(row.subtitle),
    body: nonEmpty(row.body),
    photos: parseLandingPhotos(row.photos, supabaseUrl, `section ${row.id}`),
    items: row.items,
  }
}

export function landingPageFromRows(page: PageRow, sections: SectionRow[], supabaseUrl: string): LandingPage {
  const label = nonEmpty(page.cta_label)
  const href = nonEmpty(page.cta_href)
  return {
    id: page.id,
    hubSlug: page.hub_slug,
    slug: page.slug,
    metaTitle: page.meta_title,
    metaDescription: page.meta_description,
    h1: page.h1,
    heroDescription: nonEmpty(page.hero_description),
    heroGallery: parseLandingPhotos(page.hero_gallery, supabaseUrl, `page ${page.hub_slug}/${page.slug} hero`),
    cta: label != null && href != null ? { label, href } : null,
    visible: page.visible,
    updatedAt: page.updated_at,
    sections: sections
      .filter(s => s.page_id === page.id)
      .sort((a, b) => a.position - b.position)
      .map(s => landingSectionFromRow(s, supabaseUrl)),
  }
}

/** The public path of a page. */
export function landingPagePath(hubSlug: string, slug: string): string {
  return `/${hubSlug}/${slug}`
}
