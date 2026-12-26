import { revalidatePath } from 'next/cache'
import type { CmsWriter } from '@fa/db/cms/writer'
import { cmsRefreshOf } from '@fa/db/shared/cms/change'
import { refreshSite } from './public-site'

/** A save made in this panel: its own Pages screens (and the guide's, FA-A.33, the blog's and the reviews', FA-A.39) are drawn anew, then the public site is told. */
export function panelWriter(userId: string): CmsWriter {
  return {
    userId,
    changed: async (change) => {
      revalidatePath('/pages', 'layout')
      if (change.type === 'guide') revalidatePath('/guides', 'layout')
      if (change.type === 'blog-post') revalidatePath('/blog', 'layout')
      if (change.type === 'testimonials') revalidatePath('/reviews', 'layout')
      const message = cmsRefreshOf(change)
      if (message != null) await refreshSite(message)
    },
  }
}
