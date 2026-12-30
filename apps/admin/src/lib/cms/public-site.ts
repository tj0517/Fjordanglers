import { env } from '@fa/db/env'
import { panelSiteSecret } from '@fa/db/cms/shared-secret'
import type { CmsRefresh } from '@fa/db/shared/cms/change'
import { SITE_URL } from '@fa/db/shared/site'

/** Where the public site runs. A panel that is not the live one never points at the live site by itself. */
export function publicSiteUrl(): string {
  if (env.PUBLIC_SITE_URL != null) return new URL(env.PUBLIC_SITE_URL).origin
  return env.VERCEL_ENV === 'production' ? SITE_URL : 'http://localhost:3000'
}

const TIMEOUT_MS = 5_000

/** A signed call to the site, a separate deployment. Throws unless it answered 2xx, with the reason it gave. */
export async function callSite(path: string, body: object, timeoutMs = TIMEOUT_MS): Promise<void> {
  await askSite(path, body, timeoutMs)
}

/** The same call, returning what the site answered (JSON, unchecked: the caller checks it with a schema). A form goes as it is, with its files. */
export async function askSite(path: string, body: object | FormData, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  const secret = panelSiteSecret()
  if (secret == null) throw new Error('PANEL_SITE_SECRET is not set')
  const url = new URL(path, publicSiteUrl())
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') throw new Error('PUBLIC_SITE_URL must be https')
  const response = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${secret}`, ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }) },
    body: body instanceof FormData ? body : JSON.stringify(body),
    // The secret goes to the address we were given, never to wherever it redirects.
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  })
  const answer: unknown = await response.json().catch(() => null)
  if (response.ok) return answer
  throw new SiteError(response.status, reasonOf(answer))
}

/** The site refused or failed; `reason` is what it said, for a person, at most 200 characters. */
export class SiteError extends Error {
  constructor(readonly status: number, readonly reason: string | null) {
    super(`the site answered ${status}${reason != null ? `: ${reason}` : ''}`)
    this.name = 'SiteError'
  }
}

/**
 * The site and the panel are deployed one after the other: a site still on the version before does not know
 * this request. It refuses the shape before it does anything, so nothing was changed.
 */
export const isSiteBehind = (error: unknown) =>
  error instanceof SiteError && error.status === 400 && error.reason === 'Not a valid request'
export const SITE_BEHIND_TEXT = 'The website is still being updated, so nothing was done. Please try again in a few minutes.'

const reasonOf = (answer: unknown) =>
  answer != null && typeof answer === 'object' && 'error' in answer && typeof answer.error === 'string' ? answer.error.slice(0, 200) : null

/**
 * Tells the site what a save changed, so the next visit shows it (apps/web/src/app/api/cms-refresh).
 * The save is already stored: a failure is logged, never thrown.
 */
export async function refreshSite(message: CmsRefresh): Promise<void> {
  try {
    await callSite('/api/cms-refresh', message)
  } catch (error) {
    console.error('[pages] the save is stored, but the public site was not refreshed:', error instanceof Error ? error.message : error)
  }
}
