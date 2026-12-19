'use server'

/**
 * The old panel's actions for pages built from sections and shared sections (the rules and the writes are shared with the new panel:
 * packages/db/src/cms/landing-write.ts). Each action: `requireAdmin()` first, then the shared write with that
 * person's id; `siteWriter` expires this app's caches.
 */
import { requireAdmin } from '@fa/db/auth/guards'
import * as write from '@fa/db/cms/landing-write'
import type { ActionArgs } from '@fa/db/cms/writer'
import { siteWriter } from '@/lib/cms/site-writer'

export async function saveLandingPage(...args: ActionArgs<typeof write.saveLandingPage>) {
  const { userId } = await requireAdmin()
  return write.saveLandingPage(siteWriter(userId), ...args)
}

export async function saveLandingSection(...args: ActionArgs<typeof write.saveLandingSection>) {
  const { userId } = await requireAdmin()
  return write.saveLandingSection(siteWriter(userId), ...args)
}

export async function setLandingSectionVisible(...args: ActionArgs<typeof write.setLandingSectionVisible>) {
  const { userId } = await requireAdmin()
  return write.setLandingSectionVisible(siteWriter(userId), ...args)
}

export async function reorderLandingSections(...args: ActionArgs<typeof write.reorderLandingSections>) {
  const { userId } = await requireAdmin()
  return write.reorderLandingSections(siteWriter(userId), ...args)
}

export async function deleteLandingSection(...args: ActionArgs<typeof write.deleteLandingSection>) {
  const { userId } = await requireAdmin()
  return write.deleteLandingSection(siteWriter(userId), ...args)
}

export async function createSharedSection(...args: ActionArgs<typeof write.createSharedSection>) {
  const { userId } = await requireAdmin()
  return write.createSharedSection(siteWriter(userId), ...args)
}

export async function saveSharedSection(...args: ActionArgs<typeof write.saveSharedSection>) {
  const { userId } = await requireAdmin()
  return write.saveSharedSection(siteWriter(userId), ...args)
}

export async function deleteSharedSection(...args: ActionArgs<typeof write.deleteSharedSection>) {
  const { userId } = await requireAdmin()
  return write.deleteSharedSection(siteWriter(userId), ...args)
}

export async function addSharedSectionToPage(...args: ActionArgs<typeof write.addSharedSectionToPage>) {
  const { userId } = await requireAdmin()
  return write.addSharedSectionToPage(siteWriter(userId), ...args)
}

export async function saveSectionAsShared(...args: ActionArgs<typeof write.saveSectionAsShared>) {
  const { userId } = await requireAdmin()
  return write.saveSectionAsShared(siteWriter(userId), ...args)
}

export async function detachSharedSection(...args: ActionArgs<typeof write.detachSharedSection>) {
  const { userId } = await requireAdmin()
  return write.detachSharedSection(siteWriter(userId), ...args)
}

export async function saveSharedSectionPlacement(...args: ActionArgs<typeof write.saveSharedSectionPlacement>) {
  const { userId } = await requireAdmin()
  return write.saveSharedSectionPlacement(siteWriter(userId), ...args)
}

export async function setLandingPageSeasonCalendar(...args: ActionArgs<typeof write.setLandingPageSeasonCalendar>) {
  const { userId } = await requireAdmin()
  return write.setLandingPageSeasonCalendar(siteWriter(userId), ...args)
}

export async function requestLandingUploadUrl(...args: Parameters<typeof write.requestLandingUploadUrl>) {
  await requireAdmin()
  return write.requestLandingUploadUrl(...args)
}

export async function requestHubCalendarUploadUrl(...args: Parameters<typeof write.requestHubCalendarUploadUrl>) {
  await requireAdmin()
  return write.requestHubCalendarUploadUrl(...args)
}

export async function requestSharedSectionUploadUrl(...args: Parameters<typeof write.requestSharedSectionUploadUrl>) {
  await requireAdmin()
  return write.requestSharedSectionUploadUrl(...args)
}
