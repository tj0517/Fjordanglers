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
export async function readingSince(userId: string): Promise<string> {
  const db = createServiceClient()
  const read = () => db.from('inquiry_read_starts').select('started_at').eq('user_id', userId).maybeSingle()
  let { data, error } = await read()
  if (error == null && data == null) {
    ({ error } = await db.from('inquiry_read_starts').upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true }))
    if (error == null) ({ data, error } = await read())
  }
  if (error != null || data == null) throw new Error(`read start of ${userId}: ${error?.message ?? 'no row'}`)
  return data.started_at
}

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
