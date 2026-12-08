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
 *   markers   one per water (name), Reykjavík as the start point; two pin looks behind PIN_STYLE
 *             (design pass, tj 2026-12-08): 'dot' (the orange dot, the default) and 'fa' (the FA pin
 *             of our other maps, map/pin-icon.ts: navy disc, white ring, the sygnet)
 *   picking   a click on a marker or on a water's shape picks it: the slider below scrolls to its
 *             card (water-select.ts); a card picked in the slider lights its water up here (navy
 *             outline over the orange) and the map eases to it when it is out of view
 *   controls  zoom buttons, metric scale bar, attribution (Protomaps, © OpenStreetMap contributors)
 *
 * The style and the waters come from prefetch.ts: WaterMapLoader starts both when the frame comes
 * near, together with this module's chunk, so they are usually here by the time the map mounts.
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
import { basemapBase, fetchBasemapStyle, fetchWaterFeatures } from './prefetch'
import { onWaterSelect, selectWater } from './water-select'
import type { MarkerWater } from './water-map-loader'

/**
 * The marker look (tj 2026-12-08: show both, the dot stays the default). Switch here:
 *   'dot'  the orange dot with the water's name (FA-7.05)
 *   'fa'   the FA pin of the /trips and offer maps (map/pin-icon.ts) with the name
 */
const PIN_STYLE = 'dot' as 'dot' | 'fa'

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
  const res = await fetchBasemapStyle()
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
  // The picked water (none to begin with): a navy outline over its orange.
  const none: FilterSpecification = ['==', ['get', 'id'], '']
  map.addLayer({ id: 'fa-water-picked-line', type: 'line', source: 'fa-waters', filter: ['all', isLine, none],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': NAVY, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 3, 12, 5] } })
  map.addLayer({ id: 'fa-water-picked-edge', type: 'line', source: 'fa-waters', filter: ['all', isArea, none], paint: { 'line-color': NAVY, 'line-width': 3 } })
}

/** Lights one water up (or none, with null). */
function pickOnMap(map: MlMap, waterId: string | null): void {
  const id: FilterSpecification = ['==', ['get', 'id'], waterId ?? '']
  if (map.getLayer('fa-water-picked-line') != null) map.setFilter('fa-water-picked-line', ['all', ['==', ['get', 'part'], 'line'], id])
  if (map.getLayer('fa-water-picked-edge') != null) map.setFilter('fa-water-picked-edge', ['all', ['==', ['get', 'part'], 'area'], id])
}

/** The dot (FA-7.05) or the FA pin (map/pin-icon.ts), as a plain element — no Leaflet here. */
function pinElement(): HTMLSpanElement {
  const pin = document.createElement('span')
  if (PIN_STYLE === 'fa') {
    pin.style.cssText = `width:30px;height:30px;border-radius:50%;background:${NAVY};border:2.5px solid #fff;box-shadow:0 2px 10px rgba(10,46,77,.40);display:flex;align-items:center;justify-content:center;overflow:hidden;flex:none`
    const sygnet = document.createElement('img')
    sygnet.src = '/brand/sygnet.png'
    sygnet.alt = ''
    sygnet.draggable = false
    sygnet.style.cssText = 'width:17px;height:17px;object-fit:contain'
    pin.append(sygnet)
  } else {
    pin.style.cssText = `width:14px;height:14px;border-radius:50%;background:${ORANGE};border:2px solid #fff;box-shadow:0 1px 3px rgba(10,46,77,.45);flex:none`
  }
  return pin
}

/** Half the pin's width: the marker is anchored on the pin's centre, the name to its right. */
const PIN_HALF = PIN_STYLE === 'fa' ? 15 : 7

function markerElement(water: MarkerWater): HTMLButtonElement {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'f-body'
  el.dataset.waterId = water.id
  el.setAttribute('aria-label', `${water.name} — show its card`)
  el.style.cssText = 'display:flex;align-items:center;gap:6px;padding:0;border:0;background:none;cursor:pointer;'
  const label = document.createElement('span')
  label.textContent = water.name
  label.style.cssText = `font-weight:700;font-size:14px;color:${NAVY};white-space:nowrap;text-shadow:0 0 3px #fff,0 0 3px #fff,0 0 3px #fff`
  el.append(pinElement(), label)
  el.addEventListener('click', () => selectWater({ id: water.id, from: 'map' }))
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
    const base = basemapBase()
    let unsubscribe: (() => void) | null = null

    void (async () => {
      setUpMapLibre()
      const [style, data] = await Promise.all([
        basemapStyle(base).catch((err: unknown) => {
          reportWaterMapFailure('basemap', `style: ${err instanceof Error ? err.message : String(err)}`)
          fallen = true
          return plainStyle()
        }),
        fetchWaterFeatures(featuresUrl)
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
      let picked: string | null = null
      m.on('style.load', () => {
        if (data != null) addWaters(m, data)
        pickOnMap(m, picked)
      })
      // A click on a water's shape picks it, like its marker.
      for (const layer of ['fa-water-area', 'fa-water-band']) {
        m.on('click', layer, e => {
          const id = e.features?.[0]?.properties?.id
          if (typeof id === 'string') selectWater({ id, from: 'map' })
        })
        m.on('mouseenter', layer, () => { m.getCanvas().style.cursor = 'pointer' })
        m.on('mouseleave', layer, () => { m.getCanvas().style.cursor = '' })
      }
      unsubscribe = onWaterSelect(({ id, from }) => {
        picked = id
        pickOnMap(m, id)
        const water = waters.find(w => w.id === id)
        if (from === 'card' && water != null && !m.getBounds().contains(water.marker)) {
          m.easeTo({ center: water.marker, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 600 })
        }
      })

      for (const w of waters) new Marker({ element: markerElement(w), anchor: 'left', offset: [-PIN_HALF, 0] }).setLngLat(w.marker).addTo(m)
      new Marker({ element: reykjavikElement(), anchor: 'left', offset: [-5, 0] }).setLngLat(REYKJAVIK).addTo(m)
    })()

    return () => {
      cancelled = true
      unsubscribe?.()
      map?.remove()
    }
  }, [featuresUrl, waters, onGone])

  return <div ref={ref} className="h-full w-full" data-water-map="" />
}
