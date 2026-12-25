/**
 * Where the messages of a screenshot belong in a conversation (FA-A.37): which are there already, and
 * the moment of each new one, so that they read in the right order. Pure, no I/O.
 */
import type { ConfirmedMessage, ScreenMessage } from '@fa/db/shared/conversation-screens'
import { plainText } from '../ai/read-conversation'
import { warsawInstant } from '../archive/whatsapp'

export interface StoredMessage {
  from: 'client' | 'us'
  text: string
  /** ms */
  at:   number
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
/** From here a text says enough to be recognised without its exact time; "ok" does not. */
const TELLING = 15

export const momentOf = ({ day, time }: { day: string; time: string }): number => warsawInstant(Date.parse(`${day}T${time}:00Z`))

/** As the apps mark a cut: "… free on the 10th", "Hello, is the…", "… Read more". */
const withoutEdges = (text: string) => text.replace(/^(\.{3}|…)\s*/, '').replace(/\s*(\.{3}|…)?\s*(read more)?$/, '')

/**
 * How far apart in time the two are, when they are the same message; null when they are not. Equal
 * texts, or one is the visible part of the other. A short text needs the same minute (the same day when
 * the day was counted or no time is shown); a telling one may be a day and a half off, for a phone in
 * another time zone, and a week when its day was counted.
 */
function apart(read: ScreenMessage, stored: StoredMessage): number | null {
  if (read.from !== stored.from) return null
  const [a, b] = [plainText(read.text), plainText(stored.text)]
  const part = read.cut ? withoutEdges(a) : a
  const gap = read.day == null ? null : Math.abs(momentOf({ day: read.day, time: read.time }) - stored.at)
  if (a === b || (read.cut && part.length >= TELLING && b.includes(part))) {
    if (part.length >= TELLING) return gap == null ? 0 : gap <= (read.check ? 8 * 24 : 36) * HOUR ? gap : null
    return gap != null && gap <= (read.check ? 24 * HOUR : 2 * MINUTE) ? gap : null
  }
  // Saved earlier with its end or beginning cut off, now read whole.
  const saved = withoutEdges(b)
  const whole = saved.length >= TELLING && (a.startsWith(saved) || a.endsWith(saved))
  return whole && gap != null && gap <= 2 * MINUTE ? gap : null
}

/** For each message read: the index of the stored one it is, or null when it is new. Each is used once. */
function matches(read: ScreenMessage[], stored: StoredMessage[]): (number | null)[] {
  const pairs = read.flatMap((r, i) => stored.flatMap((s, j) => {
    const gap = apart(r, s)
    return gap == null ? [] : [{ i, j, gap }]
  }))
  const found: (number | null)[] = read.map(() => null)
  const used = new Set<number>()
  // The nearest in time first, so "ok" of 10:01 is not taken for "ok" of 10:02.
  for (const { i, j } of pairs.sort((a, b) => a.gap - b.gap || a.i - b.i || a.j - b.j)) {
    if (found[i] != null || used.has(j)) continue
    found[i] = j
    used.add(j)
  }
  return found
}

/** Which of the messages read are in the conversation already, by their place in `read`. */
export const knownAmong = (read: ScreenMessage[], stored: StoredMessage[]): number[] =>
  matches(read, stored).flatMap((match, i) => (match == null ? [] : [i]))

export interface PlacedMessage {
  from: 'client' | 'us'
  text: string
  /** ISO */
  at:   string
}

/**
 * The new messages with their moments. The apps show minutes: messages of one minute get a second each
 * more, after the message above them, also when that one is stored already.
 */
export function placeNew(read: ConfirmedMessage[], stored: StoredMessage[]): PlacedMessage[] {
  const found = matches(read, stored)
  const rows = read.map((message, i) => ({ message, match: found[i], at: momentOf(message) }))
    .sort((a, b) => a.at - b.at)
  const placed: PlacedMessage[] = []
  let last = -Infinity
  for (const { message, match, at } of rows) {
    if (match != null) {
      last = Math.max(last, stored[match].at)
      continue
    }
    // Only within the minute: a stored time that is far off must not carry the rest with it.
    const moment = last >= at && last < at + 2 * MINUTE ? last + 1000 : at
    last = Math.max(last, moment)
    placed.push({ from: message.from, text: message.text, at: new Date(moment).toISOString() })
  }
  return placed
}
