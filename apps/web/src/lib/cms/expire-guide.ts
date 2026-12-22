/**
 * What a change of a guide's profile expires on the site (FA-A.33): everything that reads guides by tag —
 * the profile, the guide lists, the pages built from sections and the offers — and the addresses that
 * hold them. At once: the next visitor waits for the new page. `path`: null for a guide without one.
 */
import { revalidatePath, revalidateTag } from 'next/cache'
import { CACHE_TAG_EXPERIENCES, CACHE_TAG_GUIDES } from '@fa/db/queries'
import { CACHE_TAG_LANDING } from '@fa/db/shared/landing/cache'

export function expireGuide(path: string | null): string[] {
  for (const tag of [CACHE_TAG_GUIDES, CACHE_TAG_LANDING, CACHE_TAG_EXPERIENCES]) revalidateTag(tag, { expire: 0 })
  const paths = ['/guides', ...(path == null ? [] : [path]), '/sitemap.xml']
  for (const p of paths) revalidatePath(p)
  return paths
}
