/**
 * FA-S.02 (tj 2026-12-14) — when the Closer works: only at night, only the first hour.
 *
 * A new inquiry with a US/Canadian phone, created inside the night window, with no human reply
 * `delayMinutes` later, gets the bot's first SMS. The bot then answers the client for
 * `activeMinutes` from its first SMS and is silent after that: the thread waits for tj.
 *
 * Pure: the values come from env (CLOSER_NIGHT_*, CLOSER_DELAY_MINUTES, CLOSER_ACTIVE_MINUTES)
 * through the caller, so the tests set any clock and any window.
 */

export interface NightConfig {
  /** Window start, hour 0–23 in `tz` (inclusive). */
  fromHour:      number
  /** Window end, hour 0–23 in `tz` (exclusive). from > to = the window crosses midnight. */
  toHour:        number
  tz:            string
  delayMinutes:  number
  activeMinutes: number
}

const MINUTE = 60_000

function hourIn(tz: string, at: Date): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(at))
}

export function inNightWindow(at: Date, c: Pick<NightConfig, 'fromHour' | 'toHour' | 'tz'>): boolean {
  const h = hourIn(c.tz, at)
  if (c.fromHour === c.toHour) return false
  return c.fromHour > c.toHour ? h >= c.fromHour || h < c.toHour : h >= c.fromHour && h < c.toHour
}

/**
 * The span of `created_at` a sweep at `now` picks up: inquiries at least `delayMinutes` old, and not
 * older than `delayMinutes + graceMinutes` — a sweep that ran late still catches them, a stale one is
 * left for a person.
 */
export function sweepSpan(now: Date, c: Pick<NightConfig, 'delayMinutes'>, graceMinutes = 30): { from: Date; to: Date } {
  const to = new Date(now.getTime() - c.delayMinutes * MINUTE)
  return { from: new Date(to.getTime() - graceMinutes * MINUTE), to }
}

/** Whether a new inquiry gets the bot's first SMS now (the night part; phone and thread are checked elsewhere). */
export function firstTurnDue(createdAt: Date, now: Date, c: NightConfig): boolean {
  const age = now.getTime() - createdAt.getTime()
  return age >= c.delayMinutes * MINUTE && inNightWindow(createdAt, c) && inNightWindow(now, c)
}

/** The bot answers only within `activeMinutes` of its first SMS. */
export function withinBotHour(firstBotAt: Date | null, now: Date, c: Pick<NightConfig, 'activeMinutes'>): boolean {
  if (firstBotAt == null) return true
  return now.getTime() - firstBotAt.getTime() <= c.activeMinutes * MINUTE
}
