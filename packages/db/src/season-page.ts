/**
 * The season page (`site_pages`, FA-7.20): read by the site, read and saved by the panel.
 *
 * SERVER-ONLY. A caller that writes has checked who is calling (`requireStaff()`) and passes that
 * person's id; the database writes the audit line itself.
 */
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { authorizePreview, type PreviewGrant } from './cms/preview-link'
import { env } from './env'
import { createServiceClient } from './server'
import { checkSeasonPageTexts, SEASON_PAGE_SLUG, type SeasonPageTexts } from './shared/season-page/texts'

/** PostgREST's code for a table it does not know: the migration has not run yet, which reads as a page that is off. */
const NO_TABLE = 'PGRST205'

function textsOf(stored: unknown): SeasonPageTexts | null {
  const checked = checkSeasonPageTexts(stored)
  if (checked.ok) return checked.texts
  console.error(`[season page] stored texts cannot be a page: ${Object.keys(checked.errors).join(', ')}`)
  return null
}

/** The public page, or null when it is hidden or missing. Anon client: RLS decides. */
export async function getSeasonPage(): Promise<SeasonPageTexts | null> {
  const db = createSupabaseClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await db.from('site_pages').select('texts').eq('slug', SEASON_PAGE_SLUG).eq('visible', true).maybeSingle()
  if (error?.code === NO_TABLE) return null
  if (error != null) throw new Error(`site_pages read failed: ${error.message}`)
  return data == null ? null : textsOf(data.texts)
}

/** The page whether it is visible or not: for an admin, or the holder of a signed link to this page. */
export async function getSeasonPagePreview(grant?: PreviewGrant): Promise<SeasonPageTexts | null> {
  const allowed = await authorizePreview(grant)
  const page = await getSeasonPageForPanel()
  return page != null && allowed(page.id) ? textsOf(page.texts) : null
}

/**
 * The page's texts whether it is visible or not, for a caller that holds its own proof: a confirmation
 * link still in its 7 days (FA-7.20, tj 2026-12-22). Null when the migration has not run.
 */
export async function getSeasonPageTexts(): Promise<SeasonPageTexts | null> {
  const page = await getSeasonPageForPanel()
  return page == null ? null : textsOf(page.texts)
}

/** The row as stored, for the panel's form. Null when the migration has not run. */
export async function getSeasonPageForPanel(): Promise<{ id: string; visible: boolean; texts: Record<string, unknown> } | null> {
  const { data, error } = await createServiceClient().from('site_pages').select('id, visible, texts').eq('slug', SEASON_PAGE_SLUG).maybeSingle()
  if (error?.code === NO_TABLE) return null
  if (error != null) throw new Error(`site_pages read failed: ${error.message}`)
  if (data == null) return null
  const texts = data.texts
  return { id: data.id, visible: data.visible, texts: typeof texts === 'object' && texts != null && !Array.isArray(texts) ? texts : {} }
}

/** `texts` must come from `checkSeasonPageTexts`. False when there is no row to save into. */
export async function saveSeasonPage(texts: SeasonPageTexts, visible: boolean, actorId: string): Promise<boolean> {
  const { data, error } = await createServiceClient()
    .from('site_pages')
    .update({ texts, visible, updated_by: actorId, updated_at: new Date().toISOString() })
    .eq('slug', SEASON_PAGE_SLUG)
    .select('id')
  if (error != null) throw new Error(`site_pages save failed: ${error.message}`)
  return (data ?? []).length > 0
}
