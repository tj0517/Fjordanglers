'use server'

/**
 * The CMS page of an offer in the experience panel (FA-7.13). Only an admin writes: `requireAdmin()`
 * is the first await of each action, then the service role.
 *
 *   createExperienceCmsPage   a hidden CMS page for the offer, with a starting section layout
 *   setExperienceCmsLive      the switch "On the site: old / new" — the page's `visible` (contract,
 *                             docs/tasks/_cms-tory.md); the only action that changes `visible` of an
 *                             experience page (`saveLandingPage` keeps the stored value, tj 2026-12-16)
 *
 * Switching to "new" is refused, with the reasons, when the offer is not active, the page has no H1, or
 * it has no visible inquiry form (`cmsGoLiveProblems` — the panel shows the same list). Switching back
 * to "old" is always allowed: the old look needs nothing from the CMS page.
 *
 * Every change records one `audit_log` row (the landing actions' pattern) and expires the landing
 * cache at once (`updateTag`) — the routing read of /experiences/<slug> carries that tag — plus the
 * address, its preview and the panel's pages, so the switch shows on the next request, no deploy.
 */

import { revalidatePath, updateTag } from 'next/cache'
import { z } from 'zod'
import { requireAdmin } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import { CACHE_TAG_LANDING } from '@fa/db/shared/landing/cache'
import type { Json } from '@fa/db/database.types'
import { getHubSlugForCountry } from '@fa/db/shared/destinations'
import { sectionSchema } from '@fa/db/shared/landing/section-types'
import { readExperienceCmsState } from '@fa/db/landing-experience'
import { INQUIRY_ANCHOR } from '@/components/experience-v2/inquiry-anchor'

export type ExperienceCmsResult =
  | { success: true; changed: boolean; pageId?: string }
  | { success: false; error: string; problems?: string[] }

const IdSchema = z.uuid()
const SwitchSchema = z.object({ experienceId: z.uuid(), live: z.boolean() })
const AGAIN = 'Try again, and tell a developer if it keeps happening.'

function fail(error: string, problems?: string[]): ExperienceCmsResult {
  return problems == null ? { success: false, error } : { success: false, error, problems }
}

async function writeAudit(row: { operation: 'INSERT' | 'UPDATE'; record_id: string; old_data: Json | null; new_data: Json | null; changed_by: string }): Promise<void> {
  try {
    const { error } = await createServiceClient().from('audit_log').insert({ table_name: 'landing_pages', ...row })
    if (error != null) console.error('[experience-cms audit] insert failed:', error.message)
  } catch (err) {
    console.error('[experience-cms audit] failed:', err instanceof Error ? err.message : err)
  }
}

function refresh(experienceId: string, slug: string, pageId: string): void {
  updateTag(CACHE_TAG_LANDING)
  revalidatePath(`/experiences/${slug}`)
  revalidatePath(`/experiences/${slug}/preview`)
  revalidatePath('/sitemap.xml')
  revalidatePath('/admin/experiences')
  revalidatePath(`/admin/experiences/${experienceId}`)
  revalidatePath('/admin/pages')
  revalidatePath(`/admin/pages/${pageId}`)
}

/** `text` cut to `max` characters at a word, with an ellipsis — the columns' length checks. */
function clip(text: string, max: number): string {
  const t = text.trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`
}

const SECTION_CURRENCIES = new Set(['USD', 'EUR', 'ISK', 'GBP', 'NOK', 'SEK', 'NZD'])

/**
 * The starting layout (the order of scripts/cms-content/MAPPING.md, the sections that need no content
 * of their own): the summary with the three v2 promises, the guides, the price table and the form.
 * Price, guides and rows are the offer's at render; FA-7.15/7.16 fill in the rest.
 */
function startingSections(offer: { currency: string; responseSlaHours: number }) {
  return [
    {
      type: 'offer_summary',
      items: [{
        facts: [],
        promises: ['Inquiry is free and non-binding', 'Deposit only after you accept the offer', `We answer within ${offer.responseSlaHours} h`],
        price_label: null,
        price_from_cents: null,
        currency: SECTION_CURRENCIES.has(offer.currency) ? offer.currency : 'USD',
        price_unit: null,
        cta_note: null,
        footnote: null,
      }],
    },
    { type: 'guide_portraits', items: [] },
    { type: 'offer_prices', eyebrow: 'Money', heading: 'Price', items: [] },
    { type: 'inquiry_form', items: [] },
  ] as const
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
  const starting = startingSections({ currency: offer.currency, responseSlaHours: sla }).map((s, i) => {
    const content = { eyebrow: null, heading: null, subtitle: null, body: null, photos: [], form_texts: {}, ...s }
    return { ok: sectionSchema(s.type, 'experience')?.safeParse(content).success === true, type: s.type, position: i + 1, eyebrow: content.eyebrow, heading: content.heading, items: s.items as unknown as Json }
  })
  const broken = starting.find(s => !s.ok)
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

  const rows = starting.map(s => ({ page_id: page.id, type: s.type, position: s.position, visible: true, eyebrow: s.eyebrow, heading: s.heading, items: s.items }))
  const { error: sectionsError } = await db.from('landing_sections').insert(rows)
  if (sectionsError != null) {
    console.error('[createExperienceCmsPage sections]', sectionsError.message)
    // No half-made page: without its sections it is removed again.
    await db.from('landing_pages').delete().eq('id', page.id)
    return fail(`The page could not be created. ${AGAIN}`)
  }

  await writeAudit({ operation: 'INSERT', record_id: page.id, old_data: null, new_data: { kind: 'experience', experience_id: offer.id, visible: false, sections: rows.map(r => r.type) }, changed_by: userId })
  refresh(offer.id, offer.slug, page.id)
  return { success: true, changed: true, pageId: page.id }
}

export async function setExperienceCmsLive(experienceId: string, live: boolean): Promise<ExperienceCmsResult> {
  const { userId } = await requireAdmin()
  const parsed = SwitchSchema.safeParse({ experienceId, live })
  if (!parsed.success) return fail('Unknown offer')

  const db = createServiceClient()
  let state: Awaited<ReturnType<typeof readExperienceCmsState>>
  try {
    state = await readExperienceCmsState(db, parsed.data.experienceId)
  } catch (err) {
    console.error('[setExperienceCmsLive read]', err instanceof Error ? err.message : err)
    return fail(`The switch could not be changed. ${AGAIN}`)
  }
  if (state == null) return fail('Unknown offer')
  if (state.page == null) return fail('This offer has no CMS page yet — create it first.')

  if (parsed.data.live && state.problems.length > 0) {
    return fail('The new page cannot go live yet.', state.problems)
  }
  if (state.page.visible === parsed.data.live) return { success: true, changed: false, pageId: state.page.id }

  const { data, error } = await db
    .from('landing_pages')
    .update({ visible: parsed.data.live })
    .eq('id', state.page.id)
    .eq('kind', 'experience')
    .select('id')
  if (error != null) {
    console.error('[setExperienceCmsLive update]', error.message)
    return fail(`The switch could not be changed. ${AGAIN}`)
  }
  if ((data ?? []).length === 0) return fail('The page was not found. Reload and try again.')

  await writeAudit({ operation: 'UPDATE', record_id: state.page.id, old_data: { visible: state.page.visible }, new_data: { visible: parsed.data.live }, changed_by: userId })
  refresh(state.offer.id, state.offer.slug, state.page.id)
  return { success: true, changed: true, pageId: state.page.id }
}
