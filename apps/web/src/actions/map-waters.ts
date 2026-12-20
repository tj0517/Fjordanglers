'use server'

/**
 * The old panel's actions for the water map (the rules and the writes are shared with the new panel:
 * packages/db/src/cms/map-waters-write.ts). Each action: `requireAdmin()` first, then the shared write with that
 * person's id; `siteWriter` expires this app's caches.
 */
import { requireAdmin } from '@fa/db/auth/guards'
import * as write from '@fa/db/cms/map-waters-write'
import type { ActionArgs } from '@fa/db/cms/writer'
import { siteWriter } from '@/lib/cms/site-writer'

export async function searchWaterCatalog(...args: Parameters<typeof write.searchWaterCatalog>) {
  await requireAdmin()
  return write.searchWaterCatalog(...args)
}

export async function addWaterToPage(...args: ActionArgs<typeof write.addWaterToPage>) {
  const { userId } = await requireAdmin()
  return write.addWaterToPage(siteWriter(userId), ...args)
}

export async function removeWaterFromPage(...args: ActionArgs<typeof write.removeWaterFromPage>) {
  const { userId } = await requireAdmin()
  return write.removeWaterFromPage(siteWriter(userId), ...args)
}

export async function moveWaterOnPage(...args: ActionArgs<typeof write.moveWaterOnPage>) {
  const { userId } = await requireAdmin()
  return write.moveWaterOnPage(siteWriter(userId), ...args)
}

export async function saveMapWater(...args: ActionArgs<typeof write.saveMapWater>) {
  const { userId } = await requireAdmin()
  return write.saveMapWater(siteWriter(userId), ...args)
}
