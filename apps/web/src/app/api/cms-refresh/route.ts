/**
 * POST /api/cms-refresh — the new panel (a separate deployment) says what a save changed, and the
 * public pages showing it are drawn anew on their next visit (FA-A.30).
 *
 * `Authorization: Bearer <PANEL_SITE_SECRET>`, compared in constant time; no secret configured = every
 * call is refused. The body is a closed set (`cmsRefreshSchema`): page ids and the kind of change, a
 * guide's id (FA-A.33), an article's id or "testimonials" (FA-A.39), or "hubs". The addresses are looked up here from the ids, so no caller can expire a path it chose, and
 * what is expired is exactly what the old panel's own actions expire (`changedPaths`).
 *
 * `{ expire: 0 }`, not a cache-life profile: the next visitor waits for the new page instead of being
 * served the old one once more. (`updateTag` works only in a server action.)
 */
import { revalidatePath, revalidateTag } from 'next/cache'
import { blogSlugById, guidePathById, landingPagePathsByIds } from '@fa/db/cms/page-paths'
import { panelSiteSecret, sameSecret } from '@fa/db/cms/shared-secret'
import { CACHE_TAG_HUBS } from '@fa/db/queries'
import { changedPaths, cmsRefreshSchema } from '@fa/db/shared/cms/change'
import { DESTINATION_HUBS } from '@fa/db/shared/destinations'
import { CACHE_TAG_LANDING } from '@fa/db/shared/landing/cache'
import { expireBlogPost, expireTestimonials } from '@/lib/cms/expire-content'
import { expireGuide } from '@/lib/cms/expire-guide'

export const dynamic = 'force-dynamic'

const answer = (status: number, body: { ok: true; paths: number } | { error: string }) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function POST(req: Request): Promise<Response> {
  const secret = panelSiteSecret()
  const given = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1]
  if (secret == null || given == null || !sameSecret(given, secret)) return answer(401, { error: 'Unauthorized' })

  const parsed = cmsRefreshSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return answer(400, { error: 'Unknown change' })

  if (parsed.data.type === 'hubs') {
    revalidateTag(CACHE_TAG_HUBS, { expire: 0 })
    for (const hub of DESTINATION_HUBS) revalidatePath(`/${hub.slug}`)
    return answer(200, { ok: true, paths: DESTINATION_HUBS.length })
  }

  if (parsed.data.type === 'testimonials') return answer(200, { ok: true, paths: expireTestimonials() })

  if (parsed.data.type === 'blog-post') {
    let slug: string | null = null
    let failed = false
    try {
      slug = await blogSlugById(parsed.data.postId)
    } catch (err) {
      console.error('[cms-refresh]', err instanceof Error ? err.message : err)
      failed = true
    }
    // The tag reaches the article too, so it expires even when its address could not be read.
    const paths = expireBlogPost(slug)
    return failed ? answer(500, { error: 'The address could not be read' }) : answer(200, { ok: true, paths })
  }

  if (parsed.data.type === 'guide') {
    let path: string | null = null
    let failed = false
    try {
      path = await guidePathById(parsed.data.guideId)
    } catch (err) {
      console.error('[cms-refresh]', err instanceof Error ? err.message : err)
      failed = true
    }
    // The tags reach the profile too, so they expire even when its address could not be read.
    const expired = expireGuide(path)
    return failed ? answer(500, { error: 'The address could not be read' }) : answer(200, { ok: true, paths: expired.length })
  }

  // The tag first: it alone reaches every page built from sections, even if the addresses cannot be read.
  revalidateTag(CACHE_TAG_LANDING, { expire: 0 })
  let paths: string[]
  try {
    paths = changedPaths(parsed.data.type, await landingPagePathsByIds(parsed.data.pageIds))
  } catch (err) {
    console.error('[cms-refresh]', err instanceof Error ? err.message : err)
    return answer(500, { error: 'The addresses could not be read' })
  }
  for (const path of paths) revalidatePath(path)
  return answer(200, { ok: true, paths: paths.length })
}
