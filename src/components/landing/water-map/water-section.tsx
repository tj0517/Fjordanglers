/**
 * The water map and its cards (FA-7.05), drawn in "Your guides" between the portraits and the note.
 * The map is a client island loaded when it scrolls near (WaterMapLoader); the cards are plain HTML,
 * so they are there even when the map cannot run. Geometry is not in this HTML: the map fetches it
 * from the page's `waters` route (the admin preview from `preview/waters`).
 */
import type { LandingGuideRef } from '@/lib/landing/page'
import type { PageWater } from '@/lib/map/water'
import { WaterCards } from './water-cards'
import { WaterMapLoader } from './water-map-loader'

export function WaterSection({ waters, guides, pagePath, preview, narrow }: {
  waters: readonly PageWater[]
  guides: Record<string, LandingGuideRef>
  /** `/iceland/day-trips` */
  pagePath: string
  preview: boolean
  narrow: boolean
}) {
  if (waters.length === 0) return null
  return (
    <div className="flex flex-col gap-5">
      <WaterMapLoader
        featuresUrl={`${pagePath}${preview ? '/preview' : ''}/waters`}
        waters={waters.map(w => ({ id: w.id, name: w.name, kind: w.kind, marker: w.marker }))}
      />
      <WaterCards waters={waters} guides={guides} columns={narrow ? 2 : 3} />
    </div>
  )
}
