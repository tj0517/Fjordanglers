'use server'

/**
 * The CMS page of an offer in the experience panel (FA-7.13). Only an admin writes: `requireAdmin()`
 * is the first await of each action, then the service role.
 *
 *   createExperienceCmsPage   a hidden CMS page for the offer, with a starting section layout
 *   setExperienceCmsLive      the switch "On the site: old / new" — its rules and its write are shared
 *                             with the new panel (packages/db/src/cms/offer-version-write.ts)
 *
 * Every change records one `audit_log` row (the landing actions' pattern) and expires the landing
 * cache, the address, its preview and the panel's pages at once (`siteWriter`), so the switch shows
 * on the next request, no deploy.
 */

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireAdmin } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import * as write from '@fa/db/cms/offer-version-write'
import type { ExperienceCmsResult } from '@fa/db/cms/offer-version-write'
import type { ActionArgs } from '@fa/db/cms/writer'
import type { Json } from '@fa/db/database.types'
import { getHubSlugForCountry } from '@fa/db/shared/destinations'
import { clip, offerStartingSections } from '@fa/db/shared/landing/new-page'
import { sectionSchema } from '@fa/db/shared/landing/section-types'
import { INQUIRY_ANCHOR } from '@/components/experience-v2/inquiry-anchor'
import { siteWriter } from '@/lib/cms/site-writer'

const IdSchema = z.uuid()
const AGAIN = 'Try again, and tell a developer if it keeps happening.'

const fail = (error: string): ExperienceCmsResult => ({ success: false, error })

async function writeAudit(row: { operation: 'INSERT'; record_id: string; old_data: Json | null; new_data: Json | null; changed_by: string }): Promise<void> {
  try {
    const { error } = await createServiceClient().from('audit_log').insert({ table_name: 'landing_pages', ...row })
    if (error != null) console.error('[experience-cms audit] insert failed:', error.message)
  } catch (err) {
    console.error('[experience-cms audit] failed:', err instanceof Error ? err.message : err)
  }
}

function refreshExperiences(experienceId: string): void {
  revalidatePath('/admin/experiences')
  revalidatePath(`/admin/experiences/${experienceId}`)
}

export async function createExperienceCmsPage(experienceId: string): Promise<ExperienceCmsResult> {
  const { userId } = await requireAdmin()
  if (!IdSchema.safeParse(experienceId).success) return fail('Unknown offer')

  const db = createServiceClient()
  const { data: offer, error } = await db
    .from('experience_pages')
    .select('id, slug, experience_name, country, meta_title, meta_description, region, offer_mode, currency, response_sla_hours')
    .eq('id', experienceId)
    .maybeSingle()
  if (error != null) {
    console.error('[createExperienceCmsPage read]', error.message)
    return fail(`The page could not be created. ${AGAIN}`)
  }
  if (offer == null) return fail('Unknown offer')

  const { data: existing, error: existingError } = await db
    .from('landing_pages').select('id').eq('kind', 'experience').eq('experience_id', experienceId).maybeSingle()
  if (existingError != null) {
    console.error('[createExperienceCmsPage existing]', existingError.message)
    return fail(`The page could not be created. ${AGAIN}`)
  }
  if (existing != null) return fail('This offer already has a CMS page.')

  const hub = getHubSlugForCountry(offer.country)
  if (hub == null) return fail(`No hub on the site covers “${offer.country}”, so the page has no hub to belong to.`)

  const sla = offer.response_sla_hours
  // The starting content is checked by the very schema the panel saves with, before anything is written.
  // The same starting set as a page under a hub made from an offer (FA-A.31).
  const starting = offerStartingSections({ currency: offer.currency })
  // A shared section's texts were checked when it was saved; its row here holds none (FA-7.25).
  const broken = starting.find(s => s.shared_section_id == null && sectionSchema(s.type, 'experience')?.safeParse(s).success !== true)
  if (broken != null) {
    console.error(`[createExperienceCmsPage] starting section ${broken.type} fails its schema`)
    return fail(`The page could not be created. ${AGAIN}`)
  }

  const { data: page, error: insertError } = await db
    .from('landing_pages')
    .insert({
      kind: 'experience',
      experience_id: offer.id,
      hub_slug: hub,
      slug: null,
      visible: false,
      h1: clip(offer.experience_name, 120),
      meta_title: clip(offer.meta_title ?? offer.experience_name, 60),
      meta_description: clip(
        offer.meta_description
          ?? `Guided fishing in ${offer.region}, ${offer.country}. Free inquiry, answer within ${sla} h, deposit only after you accept the offer.`,
        160,
      ),
      cta_label: offer.offer_mode === 'custom' ? 'Plan your trip' : 'Check availability',
      cta_href: INQUIRY_ANCHOR,
      back_href: `/${hub}`,
    })
    .select('id, h1, visible')
    .single()
  if (insertError != null) {
    console.error('[createExperienceCmsPage insert]', insertError.message)
    return fail(`The page could not be created. ${AGAIN}`)
  }

  const rows = starting.map(s => ({ page_id: page.id, type: s.type, position: s.position + 1, visible: true, eyebrow: s.eyebrow, heading: s.heading, items: s.items }))
  const { error: sectionsError } = await db.from('landing_sections').insert(rows)
  if (sectionsError != null) {
    console.error('[createExperienceCmsPage sections]', sectionsError.message)
    // No half-made page: without its sections it is removed again.
    await db.from('landing_pages').delete().eq('id', page.id)
    return fail(`The page could not be created. ${AGAIN}`)
  }

  await writeAudit({ operation: 'INSERT', record_id: page.id, old_data: null, new_data: { kind: 'experience', experience_id: offer.id, visible: false, sections: rows.map(r => r.type) }, changed_by: userId })
  await siteWriter(userId).changed({ type: 'pages', pages: [{ id: page.id, path: `/experiences/${offer.slug}` }] })
  refreshExperiences(offer.id)
  return { success: true, changed: true, pageId: page.id }
}

export async function setExperienceCmsLive(...args: ActionArgs<typeof write.setExperienceCmsLive>): Promise<ExperienceCmsResult> {
  const { userId } = await requireAdmin()
  const result = await write.setExperienceCmsLive(siteWriter(userId), ...args)
  if (result.success && result.changed) refreshExperiences(args[0])
  return result
}
