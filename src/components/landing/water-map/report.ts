/**
 * A water map failure → one Sentry event per kind per page view (tj, 2026-12-07), through the
 * client setup in sentry.client.config.ts (no DSN → Sentry is off and this does nothing).
 *
 *   basemap  the basemap could not be drawn (style, tiles / Range, fonts or sprites): the map falls
 *            back to our waters on a plain background (fallback B)
 *   webgl    the browser has no WebGL: the map area is hidden, the cards stay (A)
 *   chunk    the map's code could not be loaded: the map area is hidden, the cards stay (A)
 *
 * The event carries the kind and a short technical reason only — no personal data, no query string.
 */
import * as Sentry from '@sentry/nextjs'

export type WaterMapFailure = 'basemap' | 'webgl' | 'chunk'

const reported = new Set<string>()

export function reportWaterMapFailure(kind: WaterMapFailure, reason: string): void {
  const key = `${typeof window === 'undefined' ? '' : window.location.pathname}|${kind}`
  if (reported.has(key)) return
  reported.add(key)
  console.warn(`[water map] ${kind} failure: ${reason}`)
  Sentry.captureMessage(`Water map failure: ${kind}`, {
    level: 'warning',
    tags: { feature: 'water-map', failure: kind },
    extra: { reason: reason.slice(0, 200) },
  })
}
