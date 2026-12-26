'use server'

import { dataChanged } from '@/lib/data-changed'
import { requireStaff } from '@fa/db/auth/guards'
import { issueCalendarConnectLink, issueGuideInvite } from '@fa/db/guides/app-access'
import { GuideFactError } from '@fa/db/guides/facts-shared'
import {
  deleteGuideFile, deleteGuidePhoto, finishGuideFileUpload, finishGuidePhotoUpload, guideFilePreviewUrl, guidePhotoUses,
  prepareGuideFileUpload, prepareGuidePhotoUpload, setAgreementProofFile, type PhotoUse, type PreparedUpload,
} from '@fa/db/guides/files'
import {
  FinishUploadInput, GuideFileInput, GuideOnlyInput, GuidePhotoInput, InviteInput, PrepareUploadInput,
} from '@fa/db/shared/guides/screen-input'
import { calendarConnectOnSite } from '@/lib/calendar-site'
import { publicSiteUrl } from '@/lib/cms/public-site'
import type { SaveResult } from '@/lib/save-result'

// FA-A.16 — the guide card's APP, AGREEMENT, FILES and PHOTOS. Each action: who is calling, then the
// shape of the input, then one @fa/db function with that person's id. Arguments are `unknown` because
// anyone can post anything to a server action. Links and tokens are returned once and never logged.

const INVALID = 'Not saved: this value is not valid.'
const FAILED = 'Not saved. Please try again.'
const GONE = 'This is not here any more. The current state is shown.'

const refused = (message: string): SaveResult => ({ ok: false, reason: 'refused', message })

async function refresh(guideId: string): Promise<void> {
  await dataChanged(`/guides/${guideId}`)
}

async function save(guideId: string, write: () => Promise<unknown>): Promise<SaveResult> {
  let result: SaveResult = { ok: true }
  try {
    await write()
  } catch (error) {
    const code = error instanceof GuideFactError ? error.code : 'failed'
    if (code === 'failed') console.error('[admin/guide-management] save failed:', error instanceof Error ? error.message : error)
    result = code === 'not_found' || code === 'already_decided'
      ? { ok: false, reason: 'stale', message: GONE }
      : refused(code === 'invalid' ? INVALID : FAILED)
  }
  await refresh(guideId)
  return result
}

// ─── APP ─────────────────────────────────────────────────────────────────────

export type LinkResult = { ok: true; link: string; expiresAt: string } | { ok: false; message: string }

const INVITE_REFUSAL = {
  bad_email: 'Enter a valid e-mail address.',
  guide_already_linked: 'This guide already has an account.',
  guide_not_found: GONE,
  failed: 'Could not create the invite. Please try again.',
} as const

/** A one-time account invite link, shown once to copy; the guide's previous open one stops working. */
export async function createInviteLink(input: unknown): Promise<LinkResult> {
  const { userId } = await requireStaff()
  const parsed = InviteInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: INVALID }
  const issued = await issueGuideInvite({ ...parsed.data, actorId: userId })
  await refresh(parsed.data.guideId)
  if (!issued.ok) return { ok: false, message: INVITE_REFUSAL[issued.reason] }
  return { ok: true, link: `${publicSiteUrl()}/invite/${issued.code}`, expiresAt: issued.expiresAt }
}

/** A one-time "Connect with your calendar" link, shown once to copy; the guide's unused one stops working. */
const CALENDAR_UNAVAILABLE = 'The calendar is not available on the site right now, so no link was created.'

export async function createCalendarLink(input: unknown): Promise<LinkResult> {
  const { userId } = await requireStaff()
  const parsed = GuideOnlyInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: INVALID }
  // The site holds the calendar key: without it a link would only lead the guide to "not available".
  const onSite = await calendarConnectOnSite()
  if (onSite !== 'available') {
    return { ok: false, message: onSite === 'unavailable' ? CALENDAR_UNAVAILABLE : 'Could not check the calendar on the site. No link was created; please try again.' }
  }
  try {
    const { token, expiresAt } = await issueCalendarConnectLink(parsed.data.guideId, userId)
    return { ok: true, link: `${publicSiteUrl()}/connect-calendar/${token}`, expiresAt }
  } catch (error) {
    console.error('[admin/guide-management] calendar link failed:', error instanceof Error ? error.name : 'error')
    return { ok: false, message: 'Could not create the link. Please try again.' }
  } finally {
    await refresh(parsed.data.guideId)
  }
}

// ─── FILES and PHOTOS ────────────────────────────────────────────────────────

/** Checks the file and returns where the browser may put it. Nothing is recorded yet. */
export async function prepareFileUpload(input: unknown): Promise<PreparedUpload> {
  await requireStaff()
  const parsed = PrepareUploadInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: INVALID }
  return prepareGuideFileUpload(parsed.data)
}

/** Checks what arrived and records it with the person. */
export async function finishFileUpload(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = FinishUploadInput.safeParse(input)
  if (!parsed.success) return refused(INVALID)
  let message: string | null = null
  const result = await save(parsed.data.guideId, async () => {
    const done = await finishGuideFileUpload({ ...parsed.data, actorId: userId })
    if (!done.ok) message = done.message
  })
  return message == null ? result : refused(message)
}

/** A link to the file that works for a few minutes. */
export async function previewFile(input: unknown): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  await requireStaff()
  const parsed = GuideFileInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: INVALID }
  const url = await guideFilePreviewUrl(parsed.data)
  return url == null ? { ok: false, message: GONE } : { ok: true, url }
}

/** Deletes the file; if it was the agreement proof, the proof becomes empty. */
export async function deleteFile(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = GuideFileInput.safeParse(input)
  if (!parsed.success) return refused(INVALID)
  return save(parsed.data.guideId, () => deleteGuideFile({ ...parsed.data, actorId: userId }))
}

/** The agreement proof := this file, confirmed by the caller. */
export async function chooseProofFile(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = GuideFileInput.safeParse(input)
  if (!parsed.success) return refused(INVALID)
  return save(parsed.data.guideId, () => setAgreementProofFile({ ...parsed.data, actorId: userId }))
}

export async function preparePhotoUpload(input: unknown): Promise<PreparedUpload> {
  await requireStaff()
  const parsed = PrepareUploadInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: INVALID }
  return prepareGuidePhotoUpload(parsed.data)
}

export async function finishPhotoUpload(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = FinishUploadInput.safeParse(input)
  if (!parsed.success) return refused(INVALID)
  let message: string | null = null
  const result = await save(parsed.data.guideId, async () => {
    const done = await finishGuidePhotoUpload({ ...parsed.data, actorId: userId })
    if (!done.ok) message = done.message
  })
  return message == null ? result : refused(message)
}

/** Where the site uses the photo now — shown before a delete (tj, 2026-12-21). */
export async function photoUses(input: unknown): Promise<{ ok: true; uses: PhotoUse[] } | { ok: false; message: string }> {
  await requireStaff()
  const parsed = GuidePhotoInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: INVALID }
  const uses = await guidePhotoUses(parsed.data)
  return uses == null ? { ok: false, message: GONE } : { ok: true, uses }
}

export async function deletePhoto(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = GuidePhotoInput.safeParse(input)
  if (!parsed.success) return refused(INVALID)
  return save(parsed.data.guideId, () => deleteGuidePhoto({ ...parsed.data, actorId: userId }))
}
