/**
 * Where the panel may send someone after sign-in: a section, or an address below one. Everything
 * else — absolute URLs, `//host`, backslash tricks, query strings, unknown paths — is Inquiries.
 */
import { HOME_PATH, SECTIONS } from './sections'

const BELOW_SECTION = /^(?:\/[A-Za-z0-9_-]+)*$/

export function safeNextPath(next: unknown): string {
  if (typeof next !== 'string') return HOME_PATH
  const allowed = SECTIONS.some(({ href }) => next.startsWith(href) && BELOW_SECTION.test(next.slice(href.length)))
  return allowed ? next : HOME_PATH
}
