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

/**
 * Tells the site, a separate deployment, what a save changed, so the next visit shows it
 * (apps/web/src/app/api/cms-refresh). The save is already stored: a failure is logged, never thrown.
 */
export async function refreshSite(message: CmsRefresh): Promise<void> {
  try {
    const secret = panelSiteSecret()
    if (secret == null) throw new Error('PANEL_SITE_SECRET is not set')
    const url = new URL('/api/cms-refresh', publicSiteUrl())
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') throw new Error('PUBLIC_SITE_URL must be https')
    const response = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify(message),
      // The secret goes to the address we were given, never to wherever it redirects.
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`the site answered ${response.status}`)
  } catch (error) {
    console.error('[pages] the save is stored, but the public site was not refreshed:', error instanceof Error ? error.message : error)
  }
}
