/**
 * What each person of the team has read (FA-A.23) — behind the unread dot of the new panel.
 * SERVER-ONLY and guarded by the caller; the person's id comes from the session, never from the input.
 *
 * "Newer" is by `messages.created_at`, when a message reached us: one linked to the inquiry later, with
 * an old date, is still news.
 */
import { createServiceClient } from '@fa/db/server'

/**
 * Since when things can be unread for this person: the first time they opened the list. What arrived
 * earlier counts as read, so nothing is lit on launch day, nor for a new member of the team.
 */
export async function readingSince(userId: string): Promise<{ since: string; firstTime: boolean }> {
  const db = createServiceClient()
  const start = () => db.from('inquiry_read_starts').select('started_at').eq('user_id', userId)
  const { data: known, error } = await start().maybeSingle()
  if (error != null) throw new Error(`read start of ${userId}: ${error.message}`)
  if (known != null) return { since: known.started_at, firstTime: false }

  const { error: refused } = await db.from('inquiry_read_starts').upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true })
  if (refused != null) throw new Error(`read start of ${userId}: ${refused.message}`)
  const { data: made, error: lost } = await start().abortSignal(askAgain()).single()
  if (lost != null) throw new Error(`read start of ${userId}: ${lost.message}`)
  return { since: made.started_at, firstTime: true }
}

/**
 * For `.abortSignal()` of a read that repeats an earlier one of the same screen. While a page renders,
 * React answers the same GET from memory, unless it carries a signal.
 */
export const askAgain = () => new AbortController().signal

/** Read up to `seenThrough`, for this person only. Moves forward only. */
export async function markInquiryRead(userId: string, inquiryId: string, seenThrough: string): Promise<void> {
  const db = createServiceClient()
  const { error } = await db.from('inquiry_read_marks').upsert(
    { user_id: userId, inquiry_id: inquiryId, seen_through: seenThrough },
    { onConflict: 'inquiry_id,user_id', ignoreDuplicates: true },
  )
  if (error != null) throw new Error(`read mark: ${error.message}`)
  const { error: moved } = await db.from('inquiry_read_marks').update({ seen_through: seenThrough })
    .eq('user_id', userId).eq('inquiry_id', inquiryId).lt('seen_through', seenThrough)
  if (moved != null) throw new Error(`read mark: ${moved.message}`)
}
