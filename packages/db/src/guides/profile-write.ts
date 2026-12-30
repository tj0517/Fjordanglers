/**
 * The writes of a guide's public profile (FA-A.33): create, edit, show on the site, hide. One copy for
 * both panels. The caller has checked who is asking — `requireAdmin()` in the old panel, `requireStaff()`
 * in the new one — and says it with a `CmsWriter`, whose `changed` refreshes the site.
 *
 * Every write leaves an `audit_log` row with that person: the `audit_guides` trigger records the change
 * too, but a service-role write has no `auth.uid()` for it to store.
 *
 * What FA knows about the guide internally (`guide_field_values`, FA-A.10) is separate: nothing here
 * reads or writes it, and confirming a field there never changes this profile.
 */
import type { CmsWriter } from '../cms/writer'
import type { Json, TablesInsert, TablesUpdate } from '../database.types'
import { readGuideTripChoices } from '../guide-trips'
import { createServiceClient } from '../server'
import { guideProfilePath } from '../shared/guide-url'
import { missingForSite, type GuideProfile, type GuideRefusal, type MissingForSite, type PageWithGuide } from '../shared/guides/profile'
import { tripsToStore, type GuideScreen } from '../shared/guides/trips'
import { activationBlocker, slugChangeBlocker, suggestGuideSlug, validateGuideSlug } from '../shared/guides/slug'
import { listGuidePhotos } from './files'
import { sitePagesOfGuide } from './site-pages'

type Db = ReturnType<typeof createServiceClient>
type Refused = { ok: false; refusal: GuideRefusal }
export type GuideWriteResult = { ok: true; guideId: string } | Refused

const refused = (refusal: GuideRefusal): Refused => ({ ok: false, refusal })

/** Only the old panel sets these. */
type OldPanelFields = {
  pricing_model?: 'flat_fee' | 'commission'
  invite_email?: string | null
  /** Replaces the whole gallery (`guide_images`), in this order; the first is its cover. */
  gallery?: string[]
}

const COLUMNS = `
  id, slug, status, is_hidden, verified_at, pricing_model, invite_email, full_name, country, city, bio, languages,
  fish_expertise, years_experience, avatar_url, cover_url, landscape_url, instagram_url, youtube_url` as const

async function readGuide(db: Db, guideId: string) {
  const { data, error } = await db.from('guides').select(COLUMNS).eq('id', guideId).maybeSingle()
  if (error != null) throw new Error(`read: ${error.message}`)
  return data
}
type StoredGuide = NonNullable<Awaited<ReturnType<typeof readGuide>>>

/** Slugs are unique, public addresses. The database holds the rule; this says it before the write. */
async function slugTaken(db: Db, slug: string, exceptGuideId?: string): Promise<boolean> {
  const { data, error } = await db.from('guides').select('id').eq('slug', slug).maybeSingle()
  if (error != null) throw new Error(`slug: ${error.message}`)
  return data != null && data.id !== exceptGuideId
}

function refusalOfError(error: { code?: string; message: string }): GuideRefusal {
  if (error.code === '23505') return 'slug_taken'
  if (error.message.includes('guides_active_requires_slug')) return 'no_slug'
  throw new Error(`write: ${error.message}`)
}

async function audit(db: Db, by: CmsWriter, row: { operation: 'INSERT' | 'UPDATE'; id: string; old: { [k: string]: Json | undefined } | null; next: { [k: string]: Json | undefined } }) {
  const { error } = await db.from('audit_log').insert({
    table_name: 'guides', operation: row.operation, record_id: row.id, old_data: row.old, new_data: row.next, changed_by: by.userId,
  })
  if (error != null) console.error('[guide profile audit] insert failed:', error.message)
}

async function answer(label: string, work: () => Promise<GuideWriteResult>): Promise<GuideWriteResult> {
  try {
    return await work()
  } catch (err) {
    console.error(`[${label}]`, err instanceof Error ? err.message : err)
    return refused('failed')
  }
}

async function insertGallery(db: Db, guideId: string, urls: string[]) {
  if (urls.length === 0) return
  const { error } = await db.from('guide_images')
    .insert(urls.map((url, i) => ({ guide_id: guideId, url, is_cover: i === 0, sort_order: i })))
  if (error != null) console.error('[guide gallery] insert failed:', error.message)
}

// ─── Create ──────────────────────────────────────────────────────────────────

/** `onSite: false`: visitors do not see the guide until someone shows them, and the address may wait. */
export async function createGuide(
  by: CmsWriter, profile: GuideProfile, { slug, onSite, gallery = [], ...old }: { slug: string | null; onSite: boolean } & OldPanelFields,
): Promise<GuideWriteResult> {
  return answer('createGuide', async () => {
    if (slug == null && onSite) return refused('slug_missing')
    if (slug != null && validateGuideSlug(slug) != null) return refused('slug_invalid')
    const db = createServiceClient()
    if (slug != null && await slugTaken(db, slug)) return refused('slug_taken')

    const row = {
      ...profile, ...old, slug,
      user_id: null,
      is_beta_listing: true,
      is_hidden: !onSite,
      status: onSite ? 'active' : 'pending',
      verified_at: onSite ? new Date().toISOString() : null,
    } satisfies TablesInsert<'guides'>
    const { data, error } = await db.from('guides').insert(row).select('id').single()
    if (error != null) return refused(refusalOfError(error))
    await insertGallery(db, data.id, gallery)
    await audit(db, by, { operation: 'INSERT', id: data.id, old: null, next: row })
    await by.changed({ type: 'guide', guideId: data.id, path: guideProfilePath(row) })
    return { ok: true, guideId: data.id }
  })
}

// ─── Edit ────────────────────────────────────────────────────────────────────

type GuideChanges = TablesUpdate<'guides'> & { [column: string]: Json | undefined }

/** Writes what differs, and only while the guide's status is the one the caller decided on. */
async function apply(db: Db, by: CmsWriter, current: StoredGuide, wanted: GuideChanges, gallery?: string[]): Promise<GuideWriteResult> {
  const before: { [column: string]: Json | undefined } = { ...current }
  const changed: GuideChanges = Object.fromEntries(Object.entries(wanted)
    .filter(([column, value]) => value !== undefined && JSON.stringify(value) !== JSON.stringify(before[column] ?? null)))
  const columns = Object.keys(changed)
  const old = Object.fromEntries(columns.map(c => [c, before[c] ?? null]))

  if (columns.length > 0) {
    const { data, error } = await db.from('guides').update(changed).eq('id', current.id).eq('status', current.status).select('id')
    if (error != null) return refused(refusalOfError(error))
    if (data?.length === 0) return refused('changed')
  }

  let galleryBefore: string[] | null = null
  if (gallery != null) {
    const { data } = await db.from('guide_images').select('url').eq('guide_id', current.id).order('sort_order')
    const stored = (data ?? []).map(i => i.url)
    if (JSON.stringify(stored) !== JSON.stringify(gallery)) {
      galleryBefore = stored
      await db.from('guide_images').delete().eq('guide_id', current.id)
      await insertGallery(db, current.id, gallery)
    }
  }
  if (columns.length === 0 && galleryBefore == null) return { ok: true, guideId: current.id }

  await audit(db, by, {
    operation: 'UPDATE', id: current.id,
    old:  { ...old, ...(galleryBefore != null ? { guide_images: galleryBefore } : {}) },
    next: { ...changed, ...(galleryBefore != null ? { guide_images: gallery } : {}) },
  })
  await by.changed({ type: 'guide', guideId: current.id, path: guideProfilePath({ slug: changed.slug ?? current.slug }) })
  return { ok: true, guideId: current.id }
}

const verifiedNow = (current: StoredGuide) => (current.verified_at == null ? { verified_at: new Date().toISOString() } : {})

/** The old panel's whole form. `slug: undefined` leaves the address as it is. */
export async function saveGuide(
  by: CmsWriter, guideId: string, profile: GuideProfile,
  { slug, status, gallery, ...old }:
    { slug?: string | null; status?: 'pending' | 'verified' | 'active' | 'suspended' } & OldPanelFields,
): Promise<GuideWriteResult> {
  return answer('saveGuide', async () => {
    const db = createServiceClient()
    const current = await readGuide(db, guideId)
    if (current == null) return refused('not_found')

    if (slugChangeBlocker(current, slug) != null) return refused('slug_locked')
    const nextSlug = slug === undefined ? current.slug : slug
    if (slug != null) {
      if (validateGuideSlug(slug) != null) return refused('slug_invalid')
      if (slug !== current.slug && await slugTaken(db, slug, guideId)) return refused('slug_taken')
    }
    if (activationBlocker(status ?? current.status, nextSlug) != null) return refused('no_slug')

    return apply(db, by, current, {
      ...profile, ...old, slug, status,
      ...(status === 'active' || status === 'verified' ? verifiedNow(current) : {}),
    }, gallery)
  })
}

/** The photo at the top of the profile; the list card and shared links use the cover, so one picture serves both. */
const backgroundOf = (guide: StoredGuide) => guide.landscape_url ?? guide.cover_url

/**
 * The new panel's profile screen (FA-A.45): the two photos, the description and the attached trips. A
 * photo that was not on the profile before must be in the guide's gallery (`guide_photos`). The trips
 * are stored last: `trips` = everything before them was saved.
 */
export async function saveGuideScreen(by: CmsWriter, guideId: string, { avatarUrl, backgroundUrl, bio, tripIds }: GuideScreen): Promise<GuideWriteResult> {
  return answer('saveGuideScreen', async () => {
    const db = createServiceClient()
    const current = await readGuide(db, guideId)
    if (current == null) return refused('not_found')

    const onProfile = [current.avatar_url, current.cover_url, current.landscape_url]
    const added = [avatarUrl, backgroundUrl].filter(url => url != null && !onProfile.includes(url))
    if (added.length > 0) {
      const own = new Set((await listGuidePhotos(guideId)).map(p => p.url))
      if (added.some(url => url != null && !own.has(url))) return refused('photo')
    }
    const { choices, automatic, current: attached } = await readGuideTripChoices(guideId)
    if (tripIds.some(id => !choices.some(c => c.id === id))) return refused('trips')

    const saved = await apply(db, by, current, {
      avatar_url: avatarUrl, bio,
      ...(backgroundUrl === backgroundOf(current) ? {} : { landscape_url: backgroundUrl, cover_url: backgroundUrl }),
    })
    if (!saved.ok || JSON.stringify(tripIds) === JSON.stringify(attached)) return saved

    const { data: changed, error } = await db.rpc('guide_profile_pages_set', { p_guide_id: guideId, p_page_ids: tripsToStore(tripIds, automatic), p_actor: by.userId })
    if (error != null) {
      console.error('[saveGuideScreen] trips:', error.message)
      return refused('trips')
    }
    if (changed) await by.changed({ type: 'guide', guideId, path: guideProfilePath(current) })
    return saved
  })
}

/** The old panel's status buttons. They do not touch `is_hidden`; `showGuide` and `hideGuide` do. */
export async function setGuideStatus(by: CmsWriter, guideId: string, status: 'active' | 'suspended' | 'pending'): Promise<GuideWriteResult> {
  return answer('setGuideStatus', async () => {
    const db = createServiceClient()
    const current = await readGuide(db, guideId)
    if (current == null) return refused('not_found')
    if (activationBlocker(status, current.slug) != null) return refused('no_slug')
    return apply(db, by, current, { status, ...(status === 'active' ? verifiedNow(current) : {}) })
  })
}

// ─── On the site or not ──────────────────────────────────────────────────────

/** An address for a guide who never got one: from the name and the country, numbered while it is taken. */
async function freeSlug(db: Db, guide: StoredGuide): Promise<string | null> {
  const base = suggestGuideSlug(guide.full_name, guide.country)
  for (const slug of [base, ...Array.from({ length: 8 }, (_, i) => `${base}-${i + 2}`)]) {
    if (validateGuideSlug(slug) == null && !await slugTaken(db, slug)) return slug
  }
  return null
}

/**
 * Makes the profile public: active and not hidden together, whatever each was before. A guide without an
 * address gets one here (FA-A.45): the profile screen does not ask for it.
 */
export async function showGuide(by: CmsWriter, guideId: string): Promise<GuideWriteResult | { ok: false; refusal: 'incomplete'; missing: MissingForSite[] }> {
  let missing: MissingForSite[] = []
  const result = await answer('showGuide', async () => {
    const db = createServiceClient()
    const current = await readGuide(db, guideId)
    if (current == null) return refused('not_found')
    const slug = current.slug ?? await freeSlug(db, current)
    missing = missingForSite({ slug, country: current.country })
    if (missing.length > 0) return refused('no_slug')
    return apply(db, by, current, { slug, status: 'active', is_hidden: false, ...verifiedNow(current) })
  })
  return missing.length > 0 ? { ok: false, refusal: 'incomplete', missing } : result
}

/**
 * Takes the guide off the site. Visible pages that show them and are not in `seenPages` stop it: the
 * answer lists all of them, and the person confirms by calling again with their ids.
 */
export async function hideGuide(by: CmsWriter, guideId: string, seenPages: readonly string[]): Promise<GuideWriteResult | { ok: false; refusal: 'confirm'; pages: PageWithGuide[] }> {
  let pages: PageWithGuide[] = []
  const result = await answer('hideGuide', async () => {
    const db = createServiceClient()
    const current = await readGuide(db, guideId)
    if (current == null) return refused('not_found')
    const shownOn = await sitePagesOfGuide(guideId)
    if (shownOn.some(p => !seenPages.includes(p.id))) {
      pages = shownOn
      return refused('changed')
    }
    return apply(db, by, current, { is_hidden: true })
  })
  return pages.length > 0 ? { ok: false, refusal: 'confirm', pages } : result
}

// ─── Read ────────────────────────────────────────────────────────────────────

/** What the new panel's profile screen edits, as it is stored now. Null when there is no such guide. No access check. */
export async function readGuideScreen(guideId: string) {
  const guide = await readGuide(createServiceClient(), guideId)
  if (guide == null) return null
  return {
    id: guide.id, name: guide.full_name, slug: guide.slug,
    avatarUrl: guide.avatar_url, backgroundUrl: backgroundOf(guide), bio: guide.bio,
    onSite: guide.status === 'active' && !guide.is_hidden,
  }
}
