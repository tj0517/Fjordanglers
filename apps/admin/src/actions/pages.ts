'use server'

/**
 * Every action of the Pages section (FA-A.30). Each one: `requireStaff()` first, then the write it shares
 * with the old panel (packages/db/src/cms) with that person's id; the shared write checks its input.
 * `panelWriter` refreshes this panel and tells the public site.
 */
import { requireStaff } from '@fa/db/auth/guards'
import * as landing from '@fa/db/cms/landing-write'
import * as calendars from '@fa/db/cms/season-calendar-write'
import * as waters from '@fa/db/cms/map-waters-write'
import * as storage from '@fa/db/cms/storage-picker'
import * as hub from '@fa/db/cms/hub-write'
import * as hubPage from '@fa/db/cms/hub-page-write'
import * as version from '@fa/db/cms/offer-version-write'
import type { ActionArgs } from '@fa/db/cms/writer'
import { panelWriter } from '@/lib/cms/panel-writer'

// ── Whole pages under a country: create, publish, hide, delete (FA-A.31)

export async function createPageFromOffer(...args: ActionArgs<typeof hubPage.createPageFromOffer>) {
  const { userId } = await requireStaff()
  return hubPage.createPageFromOffer(panelWriter(userId), ...args)
}

export async function createBlankPage(...args: ActionArgs<typeof hubPage.createBlankPage>) {
  const { userId } = await requireStaff()
  return hubPage.createBlankPage(panelWriter(userId), ...args)
}

export async function duplicatePage(...args: ActionArgs<typeof hubPage.duplicatePage>) {
  const { userId } = await requireStaff()
  return hubPage.duplicatePage(panelWriter(userId), ...args)
}

export async function setPagePublic(...args: ActionArgs<typeof hubPage.setPagePublic>) {
  const { userId } = await requireStaff()
  return hubPage.setPagePublic(panelWriter(userId), ...args)
}

export async function deletePage(...args: ActionArgs<typeof hubPage.deletePage>) {
  const { userId } = await requireStaff()
  return hubPage.deletePage(panelWriter(userId), ...args)
}

// ── Pages and shared sections

export async function saveLandingPage(...args: ActionArgs<typeof landing.saveLandingPage>) {
  const { userId } = await requireStaff()
  return landing.saveLandingPage(panelWriter(userId), ...args)
}

export async function saveLandingSection(...args: ActionArgs<typeof landing.saveLandingSection>) {
  const { userId } = await requireStaff()
  return landing.saveLandingSection(panelWriter(userId), ...args)
}

export async function setLandingSectionVisible(...args: ActionArgs<typeof landing.setLandingSectionVisible>) {
  const { userId } = await requireStaff()
  return landing.setLandingSectionVisible(panelWriter(userId), ...args)
}

export async function reorderLandingSections(...args: ActionArgs<typeof landing.reorderLandingSections>) {
  const { userId } = await requireStaff()
  return landing.reorderLandingSections(panelWriter(userId), ...args)
}

export async function deleteLandingSection(...args: ActionArgs<typeof landing.deleteLandingSection>) {
  const { userId } = await requireStaff()
  return landing.deleteLandingSection(panelWriter(userId), ...args)
}

export async function createSharedSection(...args: ActionArgs<typeof landing.createSharedSection>) {
  const { userId } = await requireStaff()
  return landing.createSharedSection(panelWriter(userId), ...args)
}

export async function saveSharedSection(...args: ActionArgs<typeof landing.saveSharedSection>) {
  const { userId } = await requireStaff()
  return landing.saveSharedSection(panelWriter(userId), ...args)
}

export async function deleteSharedSection(...args: ActionArgs<typeof landing.deleteSharedSection>) {
  const { userId } = await requireStaff()
  return landing.deleteSharedSection(panelWriter(userId), ...args)
}

export async function addSharedSectionToPage(...args: ActionArgs<typeof landing.addSharedSectionToPage>) {
  const { userId } = await requireStaff()
  return landing.addSharedSectionToPage(panelWriter(userId), ...args)
}

export async function saveSectionAsShared(...args: ActionArgs<typeof landing.saveSectionAsShared>) {
  const { userId } = await requireStaff()
  return landing.saveSectionAsShared(panelWriter(userId), ...args)
}

export async function detachSharedSection(...args: ActionArgs<typeof landing.detachSharedSection>) {
  const { userId } = await requireStaff()
  return landing.detachSharedSection(panelWriter(userId), ...args)
}

export async function saveSharedSectionPlacement(...args: ActionArgs<typeof landing.saveSharedSectionPlacement>) {
  const { userId } = await requireStaff()
  return landing.saveSharedSectionPlacement(panelWriter(userId), ...args)
}

export async function setLandingPageSeasonCalendar(...args: ActionArgs<typeof landing.setLandingPageSeasonCalendar>) {
  const { userId } = await requireStaff()
  return landing.setLandingPageSeasonCalendar(panelWriter(userId), ...args)
}

export async function setLandingPageLocation(...args: ActionArgs<typeof landing.setLandingPageLocation>) {
  const { userId } = await requireStaff()
  return landing.setLandingPageLocation(panelWriter(userId), ...args)
}

export async function requestLandingUploadUrl(...args: Parameters<typeof landing.requestLandingUploadUrl>) {
  await requireStaff()
  return landing.requestLandingUploadUrl(...args)
}

export async function requestHubCalendarUploadUrl(...args: Parameters<typeof landing.requestHubCalendarUploadUrl>) {
  await requireStaff()
  return landing.requestHubCalendarUploadUrl(...args)
}

export async function requestSharedSectionUploadUrl(...args: Parameters<typeof landing.requestSharedSectionUploadUrl>) {
  await requireStaff()
  return landing.requestSharedSectionUploadUrl(...args)
}

// ── Season calendars

export async function createSeasonCalendar(...args: ActionArgs<typeof calendars.createSeasonCalendar>) {
  const { userId } = await requireStaff()
  return calendars.createSeasonCalendar(panelWriter(userId), ...args)
}

export async function saveSeasonCalendar(...args: ActionArgs<typeof calendars.saveSeasonCalendar>) {
  const { userId } = await requireStaff()
  return calendars.saveSeasonCalendar(panelWriter(userId), ...args)
}

export async function setDefaultSeasonCalendar(...args: ActionArgs<typeof calendars.setDefaultSeasonCalendar>) {
  const { userId } = await requireStaff()
  return calendars.setDefaultSeasonCalendar(panelWriter(userId), ...args)
}

export async function deleteSeasonCalendar(...args: ActionArgs<typeof calendars.deleteSeasonCalendar>) {
  const { userId } = await requireStaff()
  return calendars.deleteSeasonCalendar(panelWriter(userId), ...args)
}

// ── Waters on the map

export async function searchWaterCatalog(...args: Parameters<typeof waters.searchWaterCatalog>) {
  await requireStaff()
  return waters.searchWaterCatalog(...args)
}

export async function addWaterToPage(...args: ActionArgs<typeof waters.addWaterToPage>) {
  const { userId } = await requireStaff()
  return waters.addWaterToPage(panelWriter(userId), ...args)
}

export async function removeWaterFromPage(...args: ActionArgs<typeof waters.removeWaterFromPage>) {
  const { userId } = await requireStaff()
  return waters.removeWaterFromPage(panelWriter(userId), ...args)
}

export async function moveWaterOnPage(...args: ActionArgs<typeof waters.moveWaterOnPage>) {
  const { userId } = await requireStaff()
  return waters.moveWaterOnPage(panelWriter(userId), ...args)
}

export async function saveMapWater(...args: ActionArgs<typeof waters.saveMapWater>) {
  const { userId } = await requireStaff()
  return waters.saveMapWater(panelWriter(userId), ...args)
}

// ── "Choose from storage"

export async function listPickerBuckets(...args: Parameters<typeof storage.listPickerBuckets>) {
  await requireStaff()
  return storage.listPickerBuckets(...args)
}

export async function listStorageFolder(...args: Parameters<typeof storage.listStorageFolder>) {
  await requireStaff()
  return storage.listStorageFolder(...args)
}

export async function copyStoragePhoto(...args: Parameters<typeof storage.copyStoragePhoto>) {
  await requireStaff()
  return storage.copyStoragePhoto(...args)
}

export async function copyStoragePhotoToHub(...args: Parameters<typeof storage.copyStoragePhotoToHub>) {
  await requireStaff()
  return storage.copyStoragePhotoToHub(...args)
}

// ── A country's settings

export async function saveHubFields(...args: ActionArgs<typeof hub.saveHubFields>) {
  const { userId } = await requireStaff()
  return hub.saveHubFields(panelWriter(userId), ...args)
}

// ── The old / new version of an offer's page

export async function setExperienceCmsLive(...args: ActionArgs<typeof version.setExperienceCmsLive>) {
  const { userId } = await requireStaff()
  return version.setExperienceCmsLive(panelWriter(userId), ...args)
}
