'use server'

/**
 * The old panel's action for a hub's settings (the rules and the writes are shared with the new panel:
 * packages/db/src/cms/hub-write.ts). Each action: `requireAdmin()` first, then the shared write with that
 * person's id; `siteWriter` expires this app's caches.
 */
import { requireAdmin } from '@fa/db/auth/guards'
import * as write from '@fa/db/cms/hub-write'
import type { ActionArgs } from '@fa/db/cms/writer'
import { siteWriter } from '@/lib/cms/site-writer'

export async function saveHubFields(...args: ActionArgs<typeof write.saveHubFields>) {
  const { userId } = await requireAdmin()
  return write.saveHubFields(siteWriter(userId), ...args)
}
