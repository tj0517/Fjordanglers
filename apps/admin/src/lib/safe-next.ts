/**
 * Where the panel may send someone after sign-in: a section, or an address below one, with its tab at
 * most (`?tab=offer`, the link in the mail about an offer). Everything else — absolute URLs, `//host`,
 * backslash tricks, any other query, unknown paths — is "Today".
 */
import { HOME_PATH, SECTIONS } from './sections'

const BELOW_SECTION = /^(?:\/[A-Za-z0-9_-]+)*(?:\?tab=[a-z]+)?$/

export function safeNextPath(next: unknown): string {
  if (typeof next !== 'string') return HOME_PATH
  const allowed = SECTIONS.some(({ href }) => next.startsWith(href) && BELOW_SECTION.test(next.slice(href.length)))
  return allowed ? next : HOME_PATH
}

/** The address someone without a session asked for, as `next` carries it: the path, and its tab. */
export function askedPath({ pathname, searchParams }: Pick<URL, 'pathname' | 'searchParams'>): string {
  const tab = searchParams.get('tab') ?? ''
  return /^[a-z]+$/.test(tab) ? `${pathname}?tab=${tab}` : pathname
}
