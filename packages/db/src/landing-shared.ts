/**
 * Shared sections and season calendars for the admin panel (FA-7.12) — the reads behind
 * /admin/pages/shared and the page editor's "Add shared section" and calendar choice.
 *
 * Service role on the server, `requireAdmin()` first (the landing-admin.ts shape). A shared section
 * is read from `landing_shared_sections` itself (its own content), never through the resolved view.
 * "Used on" is every page with a section pointing at it — hidden ones too: an edit changes them all.
 *
 * Import only in Server Components or Server Actions — never in Client Components.
 */
import { createServiceClient } from './server'
import { requireAdmin } from './auth/guards'
import { getHubForSlug } from './shared/destinations'
import { landingPageAddressOf, landingPagePath } from './shared/landing/page'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A page as the panel names and links it. */
export type PageUse = { id: string; label: string; path: string | null }

type PageRow = {
  id: string
  kind: string
  hub_slug: string
  slug: string | null
  experience_id: string | null
  h1: string
  experience_pages: { slug: string } | null
}
const PAGE_COLUMNS = 'id, kind, hub_slug, slug, experience_id, h1, experience_pages(slug)'

function pageUse(p: PageRow): PageUse {
  const path = landingPagePath({ ...landingPageAddressOf(p), experienceSlug: p.experience_pages?.slug ?? null })
  return { id: p.id, label: path ?? p.h1, path }
}

function byLabel(a: PageUse, b: PageUse): number {
  return a.label < b.label ? -1 : a.label > b.label ? 1 : 0
}

/** Pages using each shared section, once per page, by label. */
function usesOf(rows: { shared_section_id: string | null; landing_pages: PageRow }[]): Map<string, PageUse[]> {
  const out = new Map<string, Map<string, PageUse>>()
  for (const r of rows) {
    if (r.shared_section_id == null) continue
    const pages = out.get(r.shared_section_id) ?? new Map<string, PageUse>()
    pages.set(r.landing_pages.id, pageUse(r.landing_pages))
    out.set(r.shared_section_id, pages)
  }
  return new Map([...out].map(([id, pages]) => [id, [...pages.values()].sort(byLabel)]))
}

// ─── Shared sections ───────────────────────────────────────────────────────────

export type SharedSectionListItem = { id: string; name: string; type: string; heading: string | null; updatedAt: string; usedOn: PageUse[] }

/** Every shared section by name, with the pages that use it. Throws on a failed read. */
export async function listSharedSectionsForAdmin(): Promise<SharedSectionListItem[]> {
  await requireAdmin()
  const db = createServiceClient()
  const { data, error } = await db.from('landing_shared_sections').select('id, name, type, heading, updated_at').order('name')
  if (error != null) throw new Error(`[listSharedSectionsForAdmin] ${error.message}`)
  const { data: refs, error: refsError } = await db
    .from('landing_sections').select(`shared_section_id, landing_pages!inner(${PAGE_COLUMNS})`).not('shared_section_id', 'is', null)
  if (refsError != null) throw new Error(`[listSharedSectionsForAdmin] uses: ${refsError.message}`)
  const uses = usesOf(refs ?? [])
  return (data ?? []).map(s => ({ id: s.id, name: s.name, type: s.type, heading: s.heading, updatedAt: s.updated_at, usedOn: uses.get(s.id) ?? [] }))
}

export type SharedSectionAdmin = {
  id: string
  name: string
  type: string
  eyebrow: string | null
  heading: string | null
  subtitle: string | null
  body: string | null
  photos: unknown
  items: unknown
  formTexts: unknown
  usedOn: PageUse[]
  /** The kinds of the pages using it — the save applies each kind's schema. */
  kinds: string[]
}

/** One shared section with its content and the pages using it; null for an unknown id. Throws on a failed read. */
export async function getSharedSectionForAdmin(id: string): Promise<SharedSectionAdmin | null> {
  await requireAdmin()
  if (!UUID.test(id)) return null
  const db = createServiceClient()
  const { data, error } = await db.from('landing_shared_sections').select('*').eq('id', id).maybeSingle()
  if (error != null) throw new Error(`[getSharedSectionForAdmin] ${error.message}`)
  if (data == null) return null
  const { data: refs, error: refsError } = await db
    .from('landing_sections').select(`shared_section_id, landing_pages!inner(${PAGE_COLUMNS})`).eq('shared_section_id', id)
  if (refsError != null) throw new Error(`[getSharedSectionForAdmin] uses: ${refsError.message}`)
  return {
    id: data.id,
    name: data.name,
    type: data.type,
    eyebrow: data.eyebrow,
    heading: data.heading,
    subtitle: data.subtitle,
    body: data.body,
    photos: data.photos,
    items: data.items,
    formTexts: data.form_texts,
    usedOn: usesOf(refs ?? []).get(id) ?? [],
    kinds: [...new Set((refs ?? []).map(r => r.landing_pages.kind))].sort(),
  }
}

/** The shared sections a page may insert ("Add shared section"): every one, by name. Throws on a failed read. */
export async function listSharedSectionOptions(): Promise<{ id: string; name: string; type: string }[]> {
  await requireAdmin()
  const { data, error } = await createServiceClient().from('landing_shared_sections').select('id, name, type').order('name')
  if (error != null) throw new Error(`[listSharedSectionOptions] ${error.message}`)
  return data ?? []
}

// ─── Season calendars ──────────────────────────────────────────────────────────

export type SeasonCalendarListItem = {
  id: string
  hubSlug: string
  name: string
  isDefault: boolean
  /** Pages that chose this calendar. */
  chosenBy: PageUse[]
  /** For the default: the hub's pages that chose none and so draw it. Empty for the others. */
  drawnByDefault: PageUse[]
}

/** Every season calendar, by hub, default first, then by name — with the pages drawing each. Throws on a failed read. */
export async function listSeasonCalendarsForAdmin(): Promise<SeasonCalendarListItem[]> {
  await requireAdmin()
  const db = createServiceClient()
  const { data, error } = await db.from('hub_season_calendars').select('id, hub_slug, name, is_default').order('hub_slug').order('is_default', { ascending: false }).order('name')
  if (error != null) throw new Error(`[listSeasonCalendarsForAdmin] ${error.message}`)
  const { data: pages, error: pagesError } = await db.from('landing_pages').select(`${PAGE_COLUMNS}, season_calendar_id`)
  if (pagesError != null) throw new Error(`[listSeasonCalendarsForAdmin] pages: ${pagesError.message}`)
  return (data ?? []).map(c => ({
    id: c.id,
    hubSlug: c.hub_slug,
    name: c.name,
    isDefault: c.is_default,
    chosenBy: (pages ?? []).filter(p => p.season_calendar_id === c.id).map(pageUse).sort(byLabel),
    drawnByDefault: c.is_default ? (pages ?? []).filter(p => p.hub_slug === c.hub_slug && p.season_calendar_id == null).map(pageUse).sort(byLabel) : [],
  }))
}

export type SeasonCalendarAdmin = SeasonCalendarListItem & {
  months: unknown
  species: unknown
  /** The hub's pages that chose no calendar — the pages a switch of the default changes. */
  hubPagesWithoutChoice: PageUse[]
  /** How many calendars the hub has (the only one cannot be deleted). */
  hubCalendarCount: number
}

/** One calendar with its content and the pages drawing it; null for an unknown id. Throws on a failed read. */
export async function getSeasonCalendarForAdmin(id: string): Promise<SeasonCalendarAdmin | null> {
  if (!UUID.test(id)) {
    await requireAdmin()
    return null
  }
  const all = await listSeasonCalendarsForAdmin()
  const item = all.find(c => c.id === id)
  if (item == null) return null
  const { data, error } = await createServiceClient().from('hub_season_calendars').select('months, species').eq('id', id).maybeSingle()
  if (error != null) throw new Error(`[getSeasonCalendarForAdmin] ${error.message}`)
  if (data == null) return null
  const hubDefault = all.find(c => c.hubSlug === item.hubSlug && c.isDefault)
  return {
    ...item,
    months: data.months,
    species: data.species,
    hubPagesWithoutChoice: hubDefault?.drawnByDefault ?? [],
    hubCalendarCount: all.filter(c => c.hubSlug === item.hubSlug).length,
  }
}

/** The calendars a page may choose (its own hub's) and its choice; null for an unknown hub. Throws on a failed read. */
export async function getPageCalendarChoice(page: { hubSlug: string; seasonCalendarId?: string | null }): Promise<{ options: { id: string; name: string; isDefault: boolean }[]; chosen: string | null } | null> {
  await requireAdmin()
  if (getHubForSlug(page.hubSlug) == null) return null
  const { data, error } = await createServiceClient()
    .from('hub_season_calendars').select('id, name, is_default').eq('hub_slug', page.hubSlug).order('is_default', { ascending: false }).order('name')
  if (error != null) throw new Error(`[getPageCalendarChoice] ${error.message}`)
  return { options: (data ?? []).map(c => ({ id: c.id, name: c.name, isDefault: c.is_default })), chosen: page.seasonCalendarId ?? null }
}
