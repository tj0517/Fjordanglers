'use client'

/**
 * Where the water map goes (FA-7.05): an empty frame of the map's size until it scrolls near, then
 * MapLibre and the map are loaded — never on the first screen. The frame is drawn on the server, so
 * the page does not move when the map arrives.
 *
 * Design pass (tj 2026-12-08, "the map loads slowly"): the loading starts further ahead (LOAD_AHEAD,
 * was 400 px), and the page's waters and the basemap's style are requested at the same moment as the
 * map's code (prefetch.ts) instead of after it — so the three downloads overlap.
 *
 * When the map cannot run at all (tj, 2026-12-07, A) — no WebGL, or its code fails to load — the
 * frame is removed and the water cards below stay; each failure is reported once (report.ts).
 */
import dynamic from 'next/dynamic'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { MapWaterKind } from '@fa/db/shared/map/water'
import { reportWaterMapFailure } from './report'
import { prefetchWaterMap } from './prefetch'

/** How far below the screen the frame may still be when the map starts loading (about two screens). */
const LOAD_AHEAD = '1600px 0px'

/** What a marker needs: no geometry (the map fetches that), no description. */
export type MarkerWater = { id: string; name: string; kind: MapWaterKind; marker: [number, number] }

const WaterMap = dynamic(
  () => import('./water-map').catch((err: unknown) => {
    reportWaterMapFailure('chunk', err instanceof Error ? err.message : String(err))
    return { default: function WaterMapUnavailable({ onGone }: { onGone: () => void }) {
      useEffect(onGone, [onGone])
      return null
    } }
  }),
  { ssr: false },
)

/** A browser too old for IntersectionObserver gets the cards without the map (and so does jsdom). The server assumes it has one. */
const noSubscription = () => () => {}
function useObserverSupport(): boolean {
  return useSyncExternalStore(noSubscription, () => typeof IntersectionObserver !== 'undefined', () => true)
}

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return canvas.getContext('webgl2') != null || canvas.getContext('webgl') != null
  } catch {
    return false
  }
}

export function WaterMapLoader({ featuresUrl, waters }: { featuresUrl: string; waters: MarkerWater[] }) {
  const frame = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'waiting' | 'map' | 'gone'>('waiting')
  const gone = useCallback(() => setState('gone'), [])
  const observable = useObserverSupport()

  useEffect(() => {
    const el = frame.current
    if (el == null || state !== 'waiting' || !observable) return
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return
      observer.disconnect()
      if (hasWebGL()) {
        prefetchWaterMap(featuresUrl)
        setState('map')
      } else {
        reportWaterMapFailure('webgl', 'no WebGL context')
        setState('gone')
      }
    }, { rootMargin: LOAD_AHEAD })
    observer.observe(el)
    return () => observer.disconnect()
  }, [state, observable, featuresUrl])

  if (state === 'gone' || !observable) return null
  return (
    <figure className="m-0 flex flex-col overflow-hidden" style={{ borderRadius: 20, border: '1px solid #E3DBCE', background: '#F4F1EC' }}>
      <div ref={frame} className="relative w-full aspect-[4/3] sm:aspect-[16/10]" aria-label="Map of the waters on this page" role="region">
        {state === 'map' && <WaterMap featuresUrl={featuresUrl} waters={waters} onGone={gone} />}
      </div>
      <figcaption className="f-body" style={{ padding: '10px 16px', fontSize: 13, color: '#4F6275' }}>
        Tap a water to see it below.
      </figcaption>
    </figure>
  )
}
