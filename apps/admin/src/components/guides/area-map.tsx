'use client'

/**
 * The map of a guide's areas (FA-A.12): Leaflet with leaflet-draw on OpenStreetMap tiles. Loaded only
 * in the browser (`next/dynamic`, `ssr: false`), because Leaflet needs `window` as soon as it is imported.
 * Area names reach Leaflet as React children, never as a string, which it would read as HTML.
 */
import { Fragment, useEffect, useEffectEvent, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet-draw'
import 'leaflet-draw/dist/leaflet.draw.css'
import { MapContainer, Polygon, TileLayer, Tooltip, useMap } from 'react-leaflet'
import type { GuideArea } from '@fa/db/guides/areas'
import type { Position } from '@fa/db/shared/guides/area'
import type { Bounds } from '@/lib/country-bounds'

/** One drawn outline, closed: the first point again at the end. */
export interface DrawnShape { key: number; ring: Position[] }

/** Leaflet writes these into the SVG, where the panel's tokens work as they do in CSS. */
const STYLE = { color: 'var(--color-primary)', weight: 2, fillColor: 'var(--color-primary)', fillOpacity: 0.14 }
/** What is being drawn or edited: the same navy, dashed, so it stands apart from a saved area (salmon is the button's). */
const DRAWN = { ...STYLE, dashArray: '6 4', fillOpacity: 0.22 }
// One more world to each side, so that New Zealand, next to the 180th meridian, can stand in the middle.
const WORLDS: Bounds = [[-90, -540], [90, 540]]

const FIT = { padding: [24, 24] as [number, number], maxZoom: 12 }

const toLeaflet = (ring: Position[]) => ring.slice(0, -1).map(([lng, lat]): [number, number] => [lat, lng])

function ringOf(layer: L.Polygon): Position[] {
  const corners = layer.getLatLngs().flat(2)
  // Drawn on a repeated copy of the world: back to the real one.
  const turns = Math.round(corners.reduce((sum, { lng }) => sum + lng, 0) / corners.length / 360)
  const points = corners.map(({ lat, lng }): Position => [lng - 360 * turns, lat])
  return [...points, points[0]]
}

interface Props {
  areas:   GuideArea[]
  /** Where the map opens when there are no areas. */
  initial: Bounds
  /** What is being drawn or edited now, or null. */
  draft: {
    /** An area opened for editing: the map moves to it, so that its points do not lie on each other. */
    focus:      boolean
    shapes:     DrawnShape[]
    /** The next clicks outline a new shape. */
    outlining:  boolean
    /** The first point of a new shape is on the map. */
    onStarted:  () => void
    onOutlined: (ring: Position[]) => void
    /** Outlining ended, with a shape or without one (Escape). */
    onStop:     () => void
    onEdited:   (key: number, ring: Position[]) => void
  } | null
}

/** Every shape of every area, the largest first, so that a small one inside a large one can still be pointed at. */
function shapesOf(areas: GuideArea[]) {
  return areas
    .flatMap(area => area.shape.coordinates.map(([ring], i) => {
      const bounds = L.latLngBounds(toLeaflet(ring))
      const size = (bounds.getEast() - bounds.getWest()) * (bounds.getNorth() - bounds.getSouth())
      return { key: `${area.id}:${i}`, name: area.name, ring, size }
    }))
    .sort((a, b) => b.size - a.size)
}

export default function AreaMap({ areas, initial, draft }: Props) {
  const corners = areas.flatMap(a => a.shape.coordinates.flat(2)).map(([lng, lat]): [number, number] => [lat, lng])
  return (
    <MapContainer
      bounds={corners.length > 0 ? L.latLngBounds(corners) : initial}
      boundsOptions={FIT}
      maxBounds={WORLDS} minZoom={1} scrollWheelZoom={false}
      // A click or a tap on a shape focuses it; the browser's frame around it is for the keyboard only.
      className="isolate h-[260px] w-full rounded-card border border-line lg:h-[420px] [&_path:focus:not(:focus-visible)]:outline-none"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19}
      />
      {/* Leaflet stacks layers in the order they were added and keeps the options they were made with: any change makes them all anew. */}
      <Fragment key={`${draft == null}:${areas.map(a => `${a.id}:${a.version}`).join()}`}>
        {shapesOf(areas).map(({ key, name, ring }) => (
          // While somebody draws, the clicks belong to the drawing, also on top of a saved area.
          <Polygon key={key} positions={toLeaflet(ring)} pathOptions={STYLE} interactive={draft == null}>
            {draft == null && <Tooltip sticky>{name}</Tooltip>}
          </Polygon>
        ))}
      </Fragment>
      {draft?.shapes.map((shape, i) => (
        <EditableShape key={shape.key} number={i + 1} ring={shape.ring} onEdited={ring => draft.onEdited(shape.key, ring)} />
      ))}
      {draft?.focus === true && <FitOnce rings={draft.shapes.map(s => s.ring)} />}
      {draft?.outlining === true && <Outliner onStarted={draft.onStarted} onOutlined={draft.onOutlined} onStop={draft.onStop} />}
    </MapContainer>
  )
}

function FitOnce({ rings }: { rings: Position[][] }) {
  const map = useMap()
  const fit = useEffectEvent(() => {
    const corners = rings.flatMap(toLeaflet)
    if (corners.length > 0) map.fitBounds(L.latLngBounds(corners), { ...FIT, animate: false })
  })
  useEffect(() => fit(), [map])
  return null
}

/** Outline a shape click by click; a click on the first point closes it. */
function Outliner({ onStarted, onOutlined, onStop }: {
  onStarted: () => void; onOutlined: (ring: Position[]) => void; onStop: () => void
}) {
  const map = useMap()
  const started = useEffectEvent(onStarted)
  const created = useEffectEvent((layer: L.Layer) => { if (layer instanceof L.Polygon) onOutlined(ringOf(layer)) })
  const stopped = useEffectEvent(onStop)

  useEffect(() => {
    const onCreated = (event: L.LeafletEvent) => created(event.layer)
    const onVertex = () => started()
    const onDrawStop = () => stopped()
    const tool = new L.Draw.Polygon(map as L.DrawMap, { allowIntersection: false, showArea: false, shapeOptions: DRAWN })
    map.on(L.Draw.Event.DRAWVERTEX, onVertex)
    map.on(L.Draw.Event.CREATED, onCreated)
    map.on(L.Draw.Event.DRAWSTOP, onDrawStop)
    tool.enable()
    return () => {
      map.off(L.Draw.Event.DRAWVERTEX, onVertex)
      map.off(L.Draw.Event.CREATED, onCreated)
      map.off(L.Draw.Event.DRAWSTOP, onDrawStop)
      tool.disable()
    }
  }, [map])
  return null
}

/**
 * A shape with handles: drag a point, drag a middle one to add a point, click one to remove it. Leaflet
 * owns the outline while it is on the map; `ring` is read once.
 */
function EditableShape({ ring, number, onEdited }: { ring: Position[]; number: number; onEdited: (ring: Position[]) => void }) {
  const map = useMap()
  const layer = useRef<L.Polygon | null>(null)
  const first = useRef(ring)
  const edited = useEffectEvent(onEdited)

  useEffect(() => {
    // `poly` is leaflet-draw's: while a point is dragged, the outline cannot cross itself.
    const options = { ...DRAWN, poly: { allowIntersection: false } }
    // leaflet-draw gives every polygon an `editing` handler; its types do not say so.
    const polygon = new L.Polygon(toLeaflet(first.current), options) as L.Polygon & { editing: L.Handler }
    const onEdit = () => {
      first.current = ringOf(polygon)
      edited(first.current)
    }
    polygon.on('edit', onEdit)
    polygon.addTo(map)
    polygon.editing.enable()
    layer.current = polygon
    return () => {
      polygon.off('edit', onEdit)
      polygon.editing.disable()
      polygon.remove()
      layer.current = null
    }
  }, [map])

  useEffect(() => {
    layer.current?.unbindTooltip().bindTooltip(`Shape ${number}`, { permanent: true, direction: 'center' })
  }, [number])
  return null
}
