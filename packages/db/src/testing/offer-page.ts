/**
 * A throw-away offer with its CMS page (FA-A.30), for tests inside and outside this package: the local
 * seed has no page of kind `experience`. Local stack only: the test setup aborts the run on any other database.
 */
import { randomUUID } from 'node:crypto'
import { createServiceClient } from '../server'

/** Jon Seed (supabase/seed.sql): active, not hidden. */
const SEED_GUIDE = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'

const must = (what: string, { error }: { error: { message: string } | null }) => {
  if (error != null) throw new Error(`createTestOfferPage ${what}: ${error.message}`)
}

/** `ready: false` leaves out the inquiry form, so the page may not go live. */
export async function createTestOfferPage(options: { title: string; country?: string; hubSlug?: string; location?: string | null; visible?: boolean; ready?: boolean }) {
  const { title, country = 'Argentina', hubSlug = 'patagonia', location = null, visible = false, ready = true } = options
  const db = createServiceClient()
  const offerId = randomUUID()
  const pageId = randomUUID()
  const slug = `test-offer-${offerId.slice(0, 8)}`

  must('offer', await db.from('experience_pages').insert({
    id: offerId, slug, experience_name: title, country, region: 'Test region', currency: 'USD', status: 'active',
    page_version: 2, offer_mode: 'custom', price_from: 500, price_from_cents: 50_000, price_type: 'per_person',
    min_days: 1, max_days: 4, max_anglers_per_guide: 2,
  }))
  must('guide', await db.from('experience_guides').insert({ experience_id: offerId, guide_id: SEED_GUIDE, role: 'primary', status: 'active', show_on_page: true }))
  must('page', await db.from('landing_pages').insert({
    id: pageId, kind: 'experience', hub_slug: hubSlug, experience_id: offerId, location, visible,
    meta_title: title, meta_description: title, h1: title,
  }))
  const section = (type: string, position: number) => ({ page_id: pageId, type, position, visible: true, background: 'cream', items: [] })
  must('sections', await db.from('landing_sections').insert([section('guide_portraits', 0), ...(ready ? [section('inquiry_form', 1)] : [])]))

  return {
    offerId,
    pageId,
    slug,
    path: `/experiences/${slug}`,
    row: async () => {
      const { data, error } = await db.from('landing_pages').select('location, visible').eq('id', pageId).single()
      if (error != null) throw new Error(error.message)
      return data
    },
    audit: async () => {
      const { data, error } = await db.from('audit_log').select('changed_by, old_data, new_data').eq('table_name', 'landing_pages').eq('record_id', pageId).order('changed_at')
      if (error != null) throw new Error(error.message)
      return data
    },
    sectionIds: async () => {
      const { data, error } = await db.from('landing_sections').select('id').eq('page_id', pageId).order('position')
      if (error != null) throw new Error(error.message)
      return data.map(s => s.id)
    },
    remove: async () => {
      const sections = (await db.from('landing_sections').select('id').eq('page_id', pageId)).data ?? []
      must('remove', await db.from('landing_pages').delete().eq('id', pageId))
      must('remove', await db.from('experience_pages').delete().eq('id', offerId))
      must('remove', await db.from('audit_log').delete().in('record_id', [pageId, offerId, ...sections.map(s => s.id)]))
    },
  }
}

export type TestOfferPage = Awaited<ReturnType<typeof createTestOfferPage>>
