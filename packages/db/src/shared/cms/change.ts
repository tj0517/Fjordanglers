/**
 * What a save in the Pages editor, of a guide's profile (FA-A.33), an article or a client review (FA-A.39)
 * changed on the public site (FA-A.30). One vocabulary for both apps:
 *
 *   CmsChange    what a shared write (packages/db/src/cms) reports to the app that called it
 *   CmsRefresh   the same as a message from the panel to apps/web — ids only, never an address:
 *                the site looks the addresses up itself, so a caller cannot expire a path of its choice
 *
 * Client-safe: zod only.
 */
import { z } from 'zod'

/** A changed page: its id and its public address (null when the address cannot be built). */
export type ChangedPage = { id: string; path: string | null }

/** `pages`: content, order or visibility; `waters`: the water map; `calendar`: a season calendar the pages draw. */
const PAGE_CHANGES = ['pages', 'waters', 'calendar'] as const
export type PageChangeType = (typeof PAGE_CHANGES)[number]

export type CmsChange =
  | { type: PageChangeType; pages: ChangedPage[]; sharedSectionId?: string }
  /** Only the panel's own list of shared sections changed — nothing a visitor sees. */
  | { type: 'shared-list' }
  /** A country's settings: its name is on every hub page and in the offers' breadcrumbs. */
  | { type: 'hubs' }
  /** A guide's public profile, or whether it is public: the profile, the guide lists, every page that shows them. */
  | { type: 'guide'; guideId: string; path: string | null }
  /** An article. `onSite`: it was public before the save or is after it. */
  | { type: 'blog-post'; postId: string; slug: string; onSite: boolean }
  /** A client review, or their order. */
  | { type: 'testimonials' }

/** Pages in one message. A hub or a shared section reaches all its pages at once; the whole CMS holds a few dozen. */
const REFRESH_PAGES_MAX = 500

export const cmsRefreshSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.enum(PAGE_CHANGES), pageIds: z.array(z.uuid()).max(REFRESH_PAGES_MAX) }),
  z.strictObject({ type: z.literal('hubs') }),
  z.strictObject({ type: z.literal('guide'), guideId: z.uuid() }),
  z.strictObject({ type: z.literal('blog-post'), postId: z.uuid() }),
  z.strictObject({ type: z.literal('testimonials') }),
])
export type CmsRefresh = z.infer<typeof cmsRefreshSchema>

/** The message for the site, or null when visitors see no difference. */
export function cmsRefreshOf(change: CmsChange): CmsRefresh | null {
  if (change.type === 'shared-list') return null
  if (change.type === 'hubs') return { type: 'hubs' }
  if (change.type === 'guide') return { type: 'guide', guideId: change.guideId }
  if (change.type === 'blog-post') return change.onSite ? { type: 'blog-post', postId: change.postId } : null
  if (change.type === 'testimonials') return { type: 'testimonials' }
  return { type: change.type, pageIds: change.pages.map(p => p.id) }
}

/** The public addresses that may hold the changed pages as they were. */
export function changedPaths(type: PageChangeType, paths: readonly (string | null)[]): string[] {
  const own = paths.flatMap(path => {
    if (path == null) return []
    return type === 'waters' ? [path, `${path}/waters`, `${path}/preview`] : [path, `${path}/preview`]
  })
  return type === 'pages' && paths.length > 0 ? [...own, '/sitemap.xml'] : own
}
