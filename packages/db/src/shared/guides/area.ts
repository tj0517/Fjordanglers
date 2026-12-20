/**
 * A guide's area as a person types its name and draws its shape (FA-A.12) — pure, no I/O. The database
 * has the last word (`guide_areas_*` constraints); here a refusal gets words a person understands.
 */
import { z } from 'zod'
import { entriesClash } from './price-form'
import type { PriceEntryContent } from '../../guides/price-list'

/** [longitude, latitude] */
export type Position = [number, number]

/** GeoJSON. One polygon per drawn shape, its outline only: a shape has no holes. */
export interface AreaShape {
  type:        'MultiPolygon'
  coordinates: Position[][][]
}

export type Read<T> = { ok: true; value: T } | { ok: false; message: string }
const refuse = (message: string) => ({ ok: false as const, message })

export function readAreaName(text: string): Read<string> {
  const name = text.trim()
  if (name === '') return refuse('Enter a name for the area, for example "Lake Taupō".')
  if (name.length > 100) return refuse('This name is too long: 100 characters at most.')
  if (/\p{Cc}/u.test(name)) return refuse('Enter the name in one line of plain text.')
  return { ok: true, value: name }
}

const Outline = z.object({
  type:        z.literal('MultiPolygon'),
  coordinates: z.array(z.array(z.array(z.tuple([z.number(), z.number()])).min(4)).length(1)),
})
const MAX_POINTS = 2000
// About 10 cm. Leaflet gives 15 digits, which only make the stored shape longer.
const round = (degrees: number) => Math.round(degrees * 1e6) / 1e6

export function readAreaShape(input: unknown): Read<AreaShape> {
  const parsed = Outline.safeParse(input)
  if (!parsed.success) return refuse('An area is made of closed shapes. Draw it on the map again.')
  const { coordinates } = parsed.data
  if (coordinates.length === 0) return refuse('Draw at least one shape.')
  const points = coordinates.flat(2)
  if (points.length > MAX_POINTS) return refuse(`This drawing has too many points: ${MAX_POINTS} at most.`)
  if (points.some(([lng, lat]) => Math.abs(lng) > 180 || Math.abs(lat) > 90)) return refuse('A shape goes beyond the edge of the world map.')
  if (coordinates.some(([ring]) => ring[0].join() !== ring[ring.length - 1].join())) {
    return refuse('An area is made of closed shapes. Draw it on the map again.')
  }
  return { ok: true, value: {
    type: 'MultiPolygon',
    coordinates: coordinates.map(polygon => polygon.map(ring => ring.map(([lng, lat]): Position => [round(lng), round(lat)]))),
  } }
}

/**
 * Deleting an area moves its confirmed prices to all areas. The ones that would then price the same
 * thing on the same days as an entry already valid there, put together: one answer per group.
 */
export function clashGroups<T extends PriceEntryContent & { id: string }>(moved: T[], current: T[]): { moved: T[]; current: T[] }[] {
  let groups: { moved: T[]; current: T[] }[] = []
  for (const entry of moved) {
    const against = current.filter(c => entriesClash({ ...entry, areaId: null }, c))
    if (against.length === 0) continue
    // Two moved entries against the same current one belong to one answer.
    const shared = groups.filter(g => g.current.some(c => against.includes(c)))
    groups = [
      ...groups.filter(g => !shared.includes(g)),
      {
        moved:   [...shared.flatMap(g => g.moved), entry],
        current: [...new Set([...shared.flatMap(g => g.current), ...against])],
      },
    ]
  }
  return groups
}
