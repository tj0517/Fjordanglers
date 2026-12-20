'use server'

/**
 * The old panel's actions for the season calendars of a hub (the rules and the writes are shared with the new panel:
 * packages/db/src/cms/season-calendar-write.ts). Each action: `requireAdmin()` first, then the shared write with that
 * person's id; `siteWriter` expires this app's caches.
 */
import { requireAdmin } from '@fa/db/auth/guards'
import * as write from '@fa/db/cms/season-calendar-write'
import type { ActionArgs } from '@fa/db/cms/writer'
import { siteWriter } from '@/lib/cms/site-writer'

export async function createSeasonCalendar(...args: ActionArgs<typeof write.createSeasonCalendar>) {
  const { userId } = await requireAdmin()
  return write.createSeasonCalendar(siteWriter(userId), ...args)
}

export async function saveSeasonCalendar(...args: ActionArgs<typeof write.saveSeasonCalendar>) {
  const { userId } = await requireAdmin()
  return write.saveSeasonCalendar(siteWriter(userId), ...args)
}

export async function setDefaultSeasonCalendar(...args: ActionArgs<typeof write.setDefaultSeasonCalendar>) {
  const { userId } = await requireAdmin()
  return write.setDefaultSeasonCalendar(siteWriter(userId), ...args)
}

export async function deleteSeasonCalendar(...args: ActionArgs<typeof write.deleteSeasonCalendar>) {
  const { userId } = await requireAdmin()
  return write.deleteSeasonCalendar(siteWriter(userId), ...args)
}
