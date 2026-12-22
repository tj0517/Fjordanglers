/**
 * The one-time codes of the guide app (moved from apps/web in FA-A.16, so both panels issue them):
 * the account invite (FA-M.08) and the "Connect with your calendar" link (FA-M.09).
 *
 * Each is 32 random bytes, base64url (43 characters), and travels in a link. The database stores only
 * its sha256 (hex), so a read of `guide_invites` / `guide_calendar_connect_links` cannot be turned back
 * into a working link. The plain code is shown once to whoever issued it and is never stored or logged.
 * Server-only: node:crypto.
 */
import { createHash, randomBytes } from 'node:crypto'

const CODE_RE = /^[A-Za-z0-9_-]{43}$/

function sha256Hex(code: string): string {
  return createHash('sha256').update(code, 'utf8').digest('hex')
}

/** A fresh invite code. */
export function generateInviteCode(): string {
  return randomBytes(32).toString('base64url')
}

/** The value stored in `guide_invites.token_hash`. */
export function hashInviteCode(code: string): string {
  return sha256Hex(code)
}

export function generateCalendarConnectToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString('base64url')
  return { token, tokenHash: hashCalendarConnectToken(token) }
}

/** True when the string has the shape of a token (cheap filter before any lookup). */
export function isCalendarConnectToken(value: string): boolean {
  return CODE_RE.test(value)
}

/** The value stored in `guide_calendar_connect_links.token_hash`. */
export function hashCalendarConnectToken(token: string): string {
  return sha256Hex(token)
}
