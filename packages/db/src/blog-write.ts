/**
 * The writes of the blog (FA-1.84), one copy for both panels (FA-A.39). The caller has checked who is
 * asking — `requireAdmin()` in the old panel, `requireStaff()` in the new one — and says it with a
 * `CmsWriter`, whose `changed` refreshes the site.
 *
 *   saveBlogPost         create or edit; the target status decides whether it is also a publication
 *   setBlogPostStatus    publish / unpublish an existing post without touching its content — so an
 *                        urgent unpublish never waits on a field that fails validation
 *
 * Every successful write records one `audit_log` row (tj decision 1 → A): the table has no other
 * event log for content. The row is written after the post; if it fails the failure is logged and the
 * author's save stands — a lost audit row must not undo a save.
 *
 * Rules enforced here, whatever the form sent: SEO title ≤ 60 and description ≤ 155 (E1), a slug that
 * never changes once the post has been published (E2), the fields a published post needs named in the
 * message (E4). Publishing sets `published_at` if it is empty and keeps it afterwards, so an
 * unpublished-then-republished post keeps its original date.
 *
 * Server only.
 */
import { z } from 'zod'
import { blogAuditDiff } from './blog-audit'
import type { CmsWriter } from './cms/writer'
import { env } from './env'
import { createServiceClient } from './server'
import {
  BlogPostPayloadSchema, blogConstraintMessage, isBlogImageUrl, missingForPublish, missingForPublishMessage, slugLockedFor,
  type BlogStatus, type PublishField,
} from './shared/blog/editor'

export type BlogActionResult =
  | { success: true; id: string; slug: string; status: BlogStatus }
  | { success: false; error: string; missing?: PublishField[] }

const IdSchema = z.uuid()
const CHANGED = 'The post was changed by someone else while you were editing. Reload the page and try again.'

function fail(error: string, missing?: PublishField[]): BlogActionResult {
  return missing == null ? { success: false, error } : { success: false, error, missing }
}

/** A database error → a sentence for the form; the raw text goes to the log, not to the author. */
function dbFailure(context: string, message: string): BlogActionResult {
  const human = blogConstraintMessage(message)
  if (human != null) return fail(human)
  console.error(`[${context}]`, message)
  return fail('The post could not be saved. Try again, and tell a developer if it keeps happening.')
}

const ROW_COLUMNS =
  'id, slug, title, seo_title, description, body_md, image_url, image_alt, category, country, guide_id, status, published_at'

const readPost = (id: string) => createServiceClient().from('blog_posts').select(ROW_COLUMNS).eq('id', id).maybeSingle()
type PostRow = NonNullable<Awaited<ReturnType<typeof readPost>>['data']>

/** One `audit_log` row, then the refresh. Neither ever fails the caller's save. */
async function stored(by: CmsWriter, before: PostRow | null, after: PostRow): Promise<BlogActionResult> {
  try {
    const { error } = await createServiceClient().from('audit_log').insert({
      table_name: 'blog_posts', operation: before == null ? 'INSERT' : 'UPDATE', record_id: after.id,
      ...blogAuditDiff(before, after), changed_by: by.userId,
    })
    if (error != null) console.error('[blog audit] insert failed:', error.message)
  } catch (err) {
    console.error('[blog audit] failed:', err instanceof Error ? err.message : err)
  }
  await by.changed({ type: 'blog-post', postId: after.id, slug: after.slug, onSite: before?.status === 'published' || after.status === 'published' })
  return { success: true, id: after.id, slug: after.slug, status: after.status === 'published' ? 'published' : 'draft' }
}

// ─── saveBlogPost ─────────────────────────────────────────────────────────────

export async function saveBlogPost(by: CmsWriter, id: string | null, payload: unknown): Promise<BlogActionResult> {
  if (id != null && !IdSchema.safeParse(id).success) return fail('Invalid post id')

  const parsed = BlogPostPayloadSchema.safeParse(payload)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Validation error')
  const values = parsed.data

  if (values.image_url != null && !isBlogImageUrl(values.image_url, env.NEXT_PUBLIC_SUPABASE_URL)) {
    return fail('The hero image must be uploaded with the image field, or be a site path starting with "/".')
  }

  if (values.status === 'published') {
    const missing = missingForPublish(values)
    if (missing.length > 0) return fail(missingForPublishMessage(missing), missing)
  }

  let current: PostRow | null = null
  if (id != null) {
    const { data, error } = await readPost(id)
    if (error != null) return dbFailure('saveBlogPost read', error.message)
    if (data == null) return fail('Post not found')
    current = data

    if (slugLockedFor(current) && values.slug !== current.slug) {
      return fail('The slug of a post that has been published cannot be changed — its address is already indexed by search engines.')
    }
  }

  // Publishing stamps the date once; an existing date is kept, also through an unpublish.
  const columns = {
    ...values,
    published_at: current?.published_at ?? (values.status === 'published' ? new Date().toISOString() : null),
  }

  const supabase = createServiceClient()
  if (current == null) {
    const { data, error } = await supabase.from('blog_posts').insert(columns).select(ROW_COLUMNS).single()
    if (error != null) return dbFailure('saveBlogPost insert', error.message)
    return stored(by, null, data)
  }

  let update = supabase.from('blog_posts').update(columns).eq('id', current.id)
  if (values.slug !== current.slug) {
    // The slug is changing, which the check above allowed because the post was a never-published
    // draft. Hold the write to that same state: if someone else published it in between, this
    // matches nothing instead of moving an indexed URL.
    update = update.eq('status', 'draft').is('published_at', null)
  }
  const { data, error } = await update.select(ROW_COLUMNS)
  if (error != null) return dbFailure('saveBlogPost update', error.message)
  if (data.length === 0) return fail(CHANGED)
  return stored(by, current, data[0])
}

// ─── setBlogPostStatus ────────────────────────────────────────────────────────

export async function setBlogPostStatus(by: CmsWriter, id: string, status: BlogStatus): Promise<BlogActionResult> {
  if (!IdSchema.safeParse(id).success) return fail('Invalid post id')
  if (!z.enum(['draft', 'published']).safeParse(status).success) return fail('Invalid status')

  const { data: current, error: readError } = await readPost(id)
  if (readError != null) return dbFailure('setBlogPostStatus read', readError.message)
  if (current == null) return fail('Post not found')

  if (status === 'published') {
    const missing = missingForPublish(current)
    if (missing.length > 0) return fail(missingForPublishMessage(missing), missing)
  }
  if (current.status === status) return { success: true, id: current.id, slug: current.slug, status }

  const { data, error } = await createServiceClient()
    .from('blog_posts')
    .update({ status, published_at: current.published_at ?? (status === 'published' ? new Date().toISOString() : null) })
    .eq('id', id)
    .select(ROW_COLUMNS)
  if (error != null) return dbFailure('setBlogPostStatus update', error.message)
  if (data.length === 0) return fail('Post not found')
  return stored(by, current, data[0])
}
