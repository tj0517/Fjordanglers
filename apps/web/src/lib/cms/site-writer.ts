/**
 * What a save made in THIS app expires (FA-A.30): the site's own caches at once, and the old panel's
 * screens. The new panel does the same from outside, through /api/cms-refresh.
 *
 * Server actions only: `updateTag` (Next 16) is the immediate form there — `revalidateTag(tag, 'max')`
 * would serve the old page once more.
 */
import { revalidatePath, revalidateTag, updateTag } from 'next/cache'
import type { CmsWriter } from '@fa/db/cms/writer'
import { CACHE_TAG_HUBS } from '@fa/db/queries'
import { changedPaths, type CmsChange } from '@fa/db/shared/cms/change'
import { DESTINATION_HUBS } from '@fa/db/shared/destinations'
import { CACHE_TAG_LANDING } from '@fa/db/shared/landing/cache'
import { expireBlogPost, expireTestimonials } from './expire-content'
import { expireGuide } from './expire-guide'

function expire(change: CmsChange): void {
  if (change.type === 'hubs') {
    revalidateTag(CACHE_TAG_HUBS, {})
    for (const hub of DESTINATION_HUBS) revalidatePath(`/${hub.slug}`)
    revalidatePath('/admin/hubs')
    return
  }
  if (change.type === 'guide') {
    expireGuide(change.path)
    revalidatePath('/admin/guides')
    revalidatePath(`/admin/guides/${change.guideId}`)
    return
  }
  if (change.type === 'blog-post') {
    if (change.onSite) expireBlogPost(change.slug)
    revalidatePath('/admin/blog')
    return
  }
  if (change.type === 'testimonials') {
    expireTestimonials()
    revalidatePath('/admin/testimonials')
    return
  }
  revalidatePath('/admin/pages/shared')
  if (change.type === 'shared-list') return

  updateTag(CACHE_TAG_LANDING)
  for (const path of changedPaths(change.type, change.pages.map(p => p.path))) revalidatePath(path)
  if (change.sharedSectionId != null) revalidatePath(`/admin/pages/shared/${change.sharedSectionId}`)
  revalidatePath('/admin/pages')
  for (const page of change.pages) {
    revalidatePath(`/admin/pages/${page.id}`)
    if (change.type === 'waters') revalidatePath(`/admin/pages/${page.id}/waters`)
  }
}

export function siteWriter(userId: string): CmsWriter {
  return { userId, changed: expire }
}
