/** Polish time in the newsletter section (FA-7.22), the same on every machine. */
const ZONE = 'Europe/Warsaw'

export const whenText = (iso: string): string => new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONE,
}).format(new Date(iso))

const wall = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: ZONE,
})
/** How far Polish clocks are ahead of UTC at a moment. */
function aheadMs(at: number): number {
  const part = Object.fromEntries(wall.formatToParts(at).map(({ type, value }) => [type, value]))
  return Date.parse(`${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}:${part.second}Z`) - Math.floor(at / 1000) * 1000
}

/** "2027-01-04" and "09:00" on Polish clocks as an ISO moment, or null when they are not a day and a time. */
export function polishMoment(day: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) return null
  const asUtc = Date.parse(`${day}T${time}:00Z`)
  if (Number.isNaN(asUtc) || new Date(asUtc).toISOString().slice(0, 10) !== day) return null
  // Twice: near a clock change the first guess can be on the other side of it.
  const guess = asUtc - aheadMs(asUtc)
  return new Date(asUtc - aheadMs(guess)).toISOString()
}

/** The day `days` from now on a Polish calendar, for a date field. */
export const polishDay = (days: number, now = Date.now()): string => new Date(now + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: ZONE })
