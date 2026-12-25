/**
 * PROVIDERS_DEV_FAKE for the read of a conversation (FA-A.37): the invented screenshots of
 * packages/db/src/testing/screens each carry a small colour mark in the top left corner, and the answer
 * written down for that mark comes back. Any other picture is one that could not be read. SERVER-ONLY.
 */
import sharp from 'sharp'
import type { AskConversation, ConversationAnswer } from '@fa/core/ai/read-conversation'
import { SCREENS, type ScreenName } from '@fa/db/testing/screens/screens'

/** The invented screenshot a picture is, by the colour of its mark; JPEG moves a colour by a few steps. */
async function screenOf(bytes: Buffer): Promise<ScreenName | null> {
  const { width = 0 } = await sharp(bytes).metadata()
  const size = Math.max(2, Math.floor(width * 0.03))
  // stats() looks at the picture it was given, not at what extract() makes of it: hence the step between.
  const corner = await sharp(bytes).extract({ left: 2, top: 2, width: size, height: size }).png().toBuffer()
  const { channels } = await sharp(corner).stats()
  const near = (mark: readonly number[]) => mark.every((value, i) => Math.abs(value - (channels[i]?.mean ?? -100)) < 12)
  const found = Object.entries(SCREENS).find(([, screen]) => near(screen.mark))
  return found == null ? null : (found[0] as ScreenName)
}

export const fakeReadConversation: AskConversation = async screenshots => {
  console.info('[ai] PROVIDERS_DEV_FAKE=1 — not sent: conversation read')
  const names = await Promise.all(screenshots.map(s => screenOf(s.bytes)))
  const screens = names.map(name => (name == null ? null : SCREENS[name]))
  if (screens.some(s => s == null)) throw new Error('not an invented screenshot')
  // A screenshot without the top of the conversation names nobody, and that is no reason to refuse.
  const named = screens.filter(s => s!.title != null)
  const first = named[0] ?? screens[0]
  return {
    several_clients: new Set(named.map(s => s!.title)).size > 1,
    channel: first!.channel, contact: first!.contact, trip: first!.trip,
    messages: screens.flatMap((s, i) => s!.messages.map(m => ({ ...m, screenshot: i + 1 }))),
  } satisfies ConversationAnswer
}
