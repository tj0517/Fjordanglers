/**
 * What a changed article or client review expires on the site (FA-A.39), for a save in the old panel and
 * for a message from the new one. At once: the next visitor waits for the new page.
 */
import { revalidatePath, revalidateTag } from 'next/cache'
import { CACHE_TAG_BLOG } from '@fa/db/queries'
import { DESTINATION_HUBS } from '@fa/db/shared/destinations'
import { CACHE_TAG_LANDING } from '@fa/db/shared/landing/cache'

/** The article, the list, the sitemap and the hubs that link to it. `slug`: null when it could not be read. */
export function expireBlogPost(slug: string | null): number {
  revalidateTag(CACHE_TAG_BLOG, { expire: 0 })
  const paths = ['/blog', ...(slug == null ? [] : [`/blog/${slug}`]), '/sitemap.xml', ...DESTINATION_HUBS.map(hub => `/${hub.slug}`)]
  for (const path of paths) revalidatePath(path)
  return paths.length
}

/**
 * Every page that may show a review (tj FA-1.69 D3 B): the home page, the hubs, the offers and the pages
 * built from sections. Which one shows it depends on the whole list, so a change of one reaches all.
 */
export function expireTestimonials(): number {
  revalidateTag(CACHE_TAG_LANDING, { expire: 0 })
  const paths = ['/', ...DESTINATION_HUBS.map(hub => `/${hub.slug}`)]
  for (const path of paths) revalidatePath(path)
  revalidatePath('/experiences/[slug]', 'page')
  return paths.length + 1
}
