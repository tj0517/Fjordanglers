'use server'

/**
 * A guide's public profile in the new panel (FA-A.33): create, save, show on the site, hide. Each action:
 * `requireStaff()` first, then the shape of the input, then the write shared with the old panel
 * (@fa/db/guides/profile-write) with that person's id. Arguments are `unknown`: anyone can post anything.
 */
import { requireStaff } from '@fa/db/auth/guards'
import { createGuide, hideGuide, saveGuideScreen, showGuide } from '@fa/db/guides/profile-write'
import {
  HideGuideInput, NewGuideInput, ShowGuideInput, type GuideRefusal, type MissingForSite, type PageWithGuide,
} from '@fa/db/shared/guides/profile'
import { GuideScreenInput } from '@fa/db/shared/guides/trips'
import { panelWriter } from '@/lib/cms/panel-writer'

export type ProfileFields = Partial<Record<string, string>>
export type ProfileResult = { ok: true; guideId: string } | { ok: false; message: string; fields?: ProfileFields }
export type HideResult = ProfileResult | { ok: false; confirm: PageWithGuide[] }

const FIX = 'Not saved: some fields need fixing.'

function refusal(reason: GuideRefusal): Extract<ProfileResult, { ok: false }> {
  const address = (text: string) => ({ ok: false as const, message: FIX, fields: { slug: text } })
  switch (reason) {
    case 'slug_missing':
    case 'no_slug':      return address('A guide who is on the site needs an address.')
    case 'slug_invalid': return address('Use only lowercase letters, digits and single hyphens, like inge-ronning-norway (at most 80 characters).')
    case 'slug_taken':   return address('Another guide already has this address.')
    case 'slug_locked':  return address('This profile is public, so its address cannot be changed.')
    case 'photo':        return { ok: false, message: 'Not saved: a chosen photo is not in this guide’s photos any more. Choose another one.' }
    case 'trips':        return { ok: false, message: 'The trips were not saved. Reload the page and try again.' }
    case 'not_found':    return { ok: false, message: 'This guide is not here any more.' }
    case 'changed':      return { ok: false, message: 'Someone changed this guide in the meantime. Reload the page and try again.' }
    case 'failed':       return { ok: false, message: 'Not saved. Please try again.' }
  }
}

/** The first message of each field, by the name of its input. */
function invalid(error: { issues: { path: PropertyKey[]; message: string }[] }): ProfileResult {
  const fields: ProfileFields = {}
  for (const { path, message } of error.issues) {
    const name = String(path[0] === 'profile' ? path[1] : path[0])
    fields[name] ??= message
  }
  return { ok: false, message: FIX, fields }
}

/** The guide starts off the site; only the name and the country are required. */
export async function createGuideProfile(input: unknown): Promise<ProfileResult> {
  const { userId } = await requireStaff()
  const parsed = NewGuideInput.safeParse(input)
  if (!parsed.success) return invalid(parsed.error)
  const { profile, slug } = parsed.data
  // Photos belong to a guide: they are chosen once the guide exists.
  const result = await createGuide(panelWriter(userId), { ...profile, avatar_url: null, cover_url: null, landscape_url: null }, { slug, onSite: false })
  return result.ok ? result : refusal(result.refusal)
}

/** The two photos, the description and the attached trips (FA-A.45); nothing else of the profile is touched. */
export async function saveGuideProfile(input: unknown): Promise<ProfileResult> {
  const { userId } = await requireStaff()
  const parsed = GuideScreenInput.safeParse(input)
  if (!parsed.success) return invalid(parsed.error)
  const { guideId, ...screen } = parsed.data
  const result = await saveGuideScreen(panelWriter(userId), guideId, screen)
  return result.ok ? result : refusal(result.refusal)
}

const MISSING: Record<MissingForSite, string> = { address: 'the profile address', country: 'the country' }

export async function showGuideOnSite(input: unknown): Promise<ProfileResult> {
  const { userId } = await requireStaff()
  const parsed = ShowGuideInput.safeParse(input)
  if (!parsed.success) return refusal('not_found')
  const result = await showGuide(panelWriter(userId), parsed.data.guideId)
  if (result.ok) return result
  if (result.refusal !== 'incomplete') return refusal(result.refusal)
  return { ok: false, message: `Not shown. Still missing: ${result.missing.map(m => MISSING[m]).join(' and ')}. Fill it in first.` }
}

/** Pages that show the guide and were not in `seenPages` come back to be confirmed; nothing is written then. */
export async function hideGuideFromSite(input: unknown): Promise<HideResult> {
  const { userId } = await requireStaff()
  const parsed = HideGuideInput.safeParse(input)
  if (!parsed.success) return refusal('not_found')
  const result = await hideGuide(panelWriter(userId), parsed.data.guideId, parsed.data.seenPages)
  if (result.ok) return result
  return result.refusal === 'confirm' ? { ok: false, confirm: result.pages } : refusal(result.refusal)
}
