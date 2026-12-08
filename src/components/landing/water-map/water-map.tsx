'use client'

/**
 * The water map (FA-7.05) — MapLibre GL over our own Protomaps basemap. Loaded only by
 * WaterMapLoader, when the map scrolls near: none of this (MapLibre, its worker, pmtiles, the
 * basemap) is part of the page's first load.
 *
 *   basemap   public/map/ on our origin (style.json, iceland-sw.pmtiles, fonts, sprites — see
 *             scripts/map/BASEMAP.md); no third-party map host
 *   waters    the page's geometry from its `waters` route, every water in one orange (tj,
 *             2026-12-07): lakes and river areas filled, river and stream lines as a wide
 *             translucent band with a thin solid line down its middle
 *   markers   one per water (name), a click scrolls its card into view; Reykjavík as the start point
 *   controls  zoom buttons, metric scale bar, attribution (Protomaps, © OpenStreetMap contributors)
 *
 * Fallback B (tj, 2026-12-07): when the basemap fails — style, tiles (Range), fonts or sprites — the
 * map swaps to a plain light background and keeps our waters, markers and the OSM attribution, and
 * reports `basemap` once. Our markers and labels are HTML, so they need no fonts from the basemap.
 */
import { useEffect, useRef } from 'react'
import {
  AttributionControl,
  LngLatBounds,
  Map as MlMap,
  Marker,
  NavigationControl,
  ScaleControl,
  addProtocol,
  setWorkerUrl,
  type FilterSpecification,
  type StyleSpecification,
} from 'maplibre-gl'
import { Protocol } from 'pmtiles'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { WaterFeatureCollection } from '@/lib/map/water'
import { reportWaterMapFailure } from './report'
import { waterCardId } from './water-card-id'
import type { MarkerWater } from './water-map-loader'

/** The accent (STYLE.md) — every water on the map (tj, 2026-12-07). */
const ORANGE = '#E67E50'
const NAVY = '#0A2E4D'
/** Reykjavík, where every day trip starts. */
const REYKJAVIK: [number, number] = [-21.94, 64.146]
/** The basemap extract's bbox (scripts/map/BASEMAP.md): the map does not pan beyond it. */
const BASEMAP_BOUNDS: [[number, number], [number, number]] = [[-22.4, 63.55], [-19.2, 64.55]]
const BASEMAP_SOURCE = 'protomaps'
const OSM_ATTRIBUTION = '© <a href="https://openstreetmap.org/copyright">OpenStreetMap contributors</a>'

let protocolAdded = false
function setUpMapLibre(): void {
  if (protocolAdded) return
  protocolAdded = true
  setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString())
  addProtocol('pmtiles', new Protocol().tile)
}

/** Fallback B: a plain light background, nothing from the basemap. */
function plainStyle(): StyleSpecification {
  return { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#F4F1EC' } }] }
}

async function basemapStyle(base: string): Promise<StyleSpecification> {
  const res = await fetch(`${base}/style.json`)
  if (!res.ok) throw new Error(`style.json ${res.status}`)
  return JSON.parse((await res.text()).replaceAll('__BASEMAP__', base)) as StyleSpecification
}

function addWaters(map: MlMap, data: WaterFeatureCollection): void {
  if (map.getSource('fa-waters') != null) return
  map.addSource('fa-waters', { type: 'geojson', data, attribution: OSM_ATTRIBUTION })
  const isArea: FilterSpecification = ['==', ['get', 'part'], 'area']
  const isLine: FilterSpecification = ['==', ['get', 'part'], 'line']
  map.addLayer({ id: 'fa-water-band', type: 'line', source: 'fa-waters', filter: isLine,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ORANGE, 'line-opacity': 0.35, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 7, 10, 14, 13, 26] } })
  map.addLayer({ id: 'fa-water-line', type: 'line', source: 'fa-waters', filter: isLine,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ORANGE, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 1.2, 12, 2.5] } })
  map.addLayer({ id: 'fa-water-area', type: 'fill', source: 'fa-waters', filter: isArea, paint: { 'fill-color': ORANGE, 'fill-opacity': 0.75 } })
  map.addLayer({ id: 'fa-water-edge', type: 'line', source: 'fa-waters', filter: isArea, paint: { 'line-color': ORANGE, 'line-width': 1 } })
}

function showCard(waterId: string): void {
  const card = document.getElementById(waterCardId(waterId))
  if (card == null) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  card.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
  card.focus({ preventScroll: true })
  if (!reduce) card.animate([{ boxShadow: `0 0 0 3px ${ORANGE}` }, { boxShadow: '0 0 0 0 transparent' }], { duration: 1600, easing: 'ease-out' })
}

function markerElement(water: MarkerWater): HTMLButtonElement {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'f-body'
  el.setAttribute('aria-label', `${water.name} — show its card`)
  el.style.cssText = 'display:flex;align-items:center;gap:6px;padding:0;border:0;background:none;cursor:pointer;'
  const dot = document.createElement('span')
  dot.style.cssText = `width:14px;height:14px;border-radius:50%;background:${ORANGE};border:2px solid #fff;box-shadow:0 1px 3px rgba(10,46,77,.45);flex:none`
  const label = document.createElement('span')
  label.textContent = water.name
  label.style.cssText = `font-weight:700;font-size:14px;color:${NAVY};white-space:nowrap;text-shadow:0 0 3px #fff,0 0 3px #fff,0 0 3px #fff`
  el.append(dot, label)
  el.addEventListener('click', () => showCard(water.id))
  return el
}

function reykjavikElement(): HTMLDivElement {
  const el = document.createElement('div')
  el.className = 'f-body'
  el.style.cssText = `display:flex;align-items:center;gap:6px;font-weight:700;font-size:14px;color:${NAVY};pointer-events:none;text-shadow:0 0 3px #fff,0 0 3px #fff`
  const square = document.createElement('span')
  square.style.cssText = `width:10px;height:10px;background:${NAVY};display:inline-block`
  el.append(square, document.createTextNode('Reykjavík'))
  return el
}

function boundsOf(waters: readonly MarkerWater[], data: WaterFeatureCollection | null): LngLatBounds {
  const b = new LngLatBounds(REYKJAVIK, REYKJAVIK)
  for (const w of waters) b.extend(w.marker)
  for (const f of data?.features ?? []) {
    const coords = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates.flat(2) : f.geometry.coordinates.flat()
    for (const p of coords) b.extend(p)
  }
  return b
}

export default function WaterMap({ featuresUrl, waters, onGone }: {
  featuresUrl: string
  waters: readonly MarkerWater[]
  /** The map cannot run at all (WebGL lost on creation): the loader hides the map area. */
  onGone: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = ref.current
    if (container == null) return
    let map: MlMap | null = null
    let cancelled = false
    let fallen = false
    const base = `${window.location.origin}/map`

    void (async () => {
      setUpMapLibre()
      const [style, data] = await Promise.all([
        basemapStyle(base).catch((err: unknown) => {
          reportWaterMapFailure('basemap', `style: ${err instanceof Error ? err.message : String(err)}`)
          fallen = true
          return plainStyle()
        }),
        fetch(featuresUrl)
          .then(async r => (r.ok ? ((await r.json()) as WaterFeatureCollection) : Promise.reject(new Error(`waters ${r.status}`))))
          .catch((err: unknown) => {
            // Our own route: a server-side failure is already in Sentry (server SDK); the markers still show.
            console.error('[water map] waters:', err instanceof Error ? err.message : err)
            return null
          }),
      ])
      if (cancelled) return

      try {
        map = new MlMap({
          container,
          style,
          bounds: boundsOf(waters, data),
          fitBoundsOptions: { padding: 48 },
          maxBounds: [[BASEMAP_BOUNDS[0][0] - 0.6, BASEMAP_BOUNDS[0][1] - 0.25], [BASEMAP_BOUNDS[1][0] + 0.6, BASEMAP_BOUNDS[1][1] + 0.25]],
          minZoom: 6,
          maxZoom: 13,
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          cooperativeGestures: true,
        })
      } catch (err) {
        reportWaterMapFailure('webgl', `map: ${err instanceof Error ? err.message : String(err)}`)
        onGone()
        return
      }
      const m = map
      m.touchZoomRotate.disableRotation()
      m.addControl(new NavigationControl({ showCompass: false }), 'top-right')
      m.addControl(new ScaleControl({ unit: 'metric', maxWidth: 120 }), 'bottom-left')
      m.addControl(new AttributionControl({ compact: false }), 'bottom-right')

      const toPlain = (reason: string) => {
        if (fallen) return
        fallen = true
        reportWaterMapFailure('basemap', reason)
        m.setStyle(plainStyle(), { diff: false })
      }
      m.on('error', e => {
        const message = e.error?.message ?? ''
        const sourceId = (e as { sourceId?: unknown }).sourceId
        if (sourceId === BASEMAP_SOURCE || /glyph|sprite|\.pbf|pmtiles|range/i.test(message)) toPlain(`${String(sourceId ?? 'style')}: ${message}`)
      })
      m.on('style.load', () => {
        if (data != null) addWaters(m, data)
      })

      for (const w of waters) new Marker({ element: markerElement(w), anchor: 'left', offset: [-7, 0] }).setLngLat(w.marker).addTo(m)
      new Marker({ element: reykjavikElement(), anchor: 'left', offset: [-5, 0] }).setLngLat(REYKJAVIK).addTo(m)
    })()

    return () => {
      cancelled = true
      map?.remove()
    }
  }, [featuresUrl, waters, onGone])

  return <div ref={ref} className="h-full w-full" data-water-map="" />
}
