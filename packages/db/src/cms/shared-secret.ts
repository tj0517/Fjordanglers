/**
 * The secret the panel and the public site share (FA-A.30): the panel signs preview links with it and
 * shows it to the refresh route. Server only — never in a NEXT_PUBLIC_ variable, a log or an address.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { env } from '../env'

const SECRET_MIN = 32

/** The configured secret, or null when it is missing or too short to be one: then everything refuses. */
export function panelSiteSecret(): string | null {
  const secret = env.PANEL_SITE_SECRET?.trim() ?? ''
  return secret.length >= SECRET_MIN ? secret : null
}

/** Equal, in a time that does not depend on where they differ (both sides hashed, so on length neither). */
export function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(given), digest(expected))
}
