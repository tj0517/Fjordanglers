/**
 * The water map's two fetches, started by WaterMapLoader as soon as the map's frame comes near —
 * at the same moment as its code, not after it (design pass, tj 2026-12-08: "the map loads slowly").
 * Before, the page's waters (GeoJSON) and the basemap's style.json were requested only once MapLibre's
 * chunk had arrived and the map had mounted; now the three downloads run side by side and the map
 * finds both answers waiting.
 *
 * One promise per URL for the page view. A failed request is not kept, so the map's own call retries
 * it once and handles the failure the way it always has (fallback B for the basemap, no waters drawn
 * for our route).
 */

const cache = new Map<string, Promise<Response>>()

function cached(url: string): Promise<Response> {
  let p = cache.get(url)
  if (p == null) {
    p = fetch(url).then(res => {
      if (!res.ok) cache.delete(url)
      return res
    }, (err: unknown) => {
      cache.delete(url)
      throw err
    })
    cache.set(url, p)
  }
  // Each caller reads its own copy of the body.
  return p.then(res => res.clone())
}

/** The basemap's folder on our own origin (public/map, scripts/map/BASEMAP.md). */
export function basemapBase(): string {
  return `${window.location.origin}/map`
}

export function fetchBasemapStyle(): Promise<Response> {
  return cached(`${basemapBase()}/style.json`)
}

export function fetchWaterFeatures(featuresUrl: string): Promise<Response> {
  return cached(featuresUrl)
}

/** Both of the map's requests, started now; the answers wait in the cache for the map. */
export function prefetchWaterMap(featuresUrl: string): void {
  void fetchBasemapStyle().catch(() => {})
  void fetchWaterFeatures(featuresUrl).catch(() => {})
}
