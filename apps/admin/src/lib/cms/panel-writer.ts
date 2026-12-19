import { revalidatePath } from 'next/cache'
import type { CmsWriter } from '@fa/db/cms/writer'
import { cmsRefreshOf } from '@fa/db/shared/cms/change'
import { refreshSite } from './public-site'

/** A save made in this panel: its own Pages screens are drawn anew, then the public site is told. */
export function panelWriter(userId: string): CmsWriter {
  return {
    userId,
    changed: async (change) => {
      revalidatePath('/pages', 'layout')
      const message = cmsRefreshOf(change)
      if (message != null) await refreshSite(message)
    },
  }
}
