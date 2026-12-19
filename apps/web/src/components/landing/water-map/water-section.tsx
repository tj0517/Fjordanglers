/**
 * The water map and its slider (FA-7.05; slider: design pass, tj 2026-12-08), drawn in "Your guides"
 * between the portraits and the note. The map is a client island loaded when it scrolls near
 * (WaterMapLoader); the slider is drawn from the first paint, so it is there even when the map cannot
 * run. Geometry is not in this HTML: the map fetches it from the page's `waters` route (the admin
 * preview from `preview/waters`), started early by prefetch.ts.
 */
import { PREVIEW_PARAM } from '@fa/db/shared/cms/preview'
import type { LandingGuideRef } from '@fa/db/shared/landing/page'
import type { PageWater } from '@fa/db/shared/map/water'
import { WaterSlider } from './water-slider'
import { WaterMapLoader } from './water-map-loader'

export function WaterSection({ waters, guides, pagePath, preview, previewLink }: {
  waters: readonly PageWater[]
  guides: Record<string, LandingGuideRef>
  /** `/iceland/day-trips` */
  pagePath: string
  preview: boolean
  /** The signed link the preview was opened with (FA-A.30): the map's own request needs it too. */
  previewLink?: string
}) {
  if (waters.length === 0) return null
  return (
    <div className="flex flex-col gap-5">
      <WaterMapLoader
        featuresUrl={`${pagePath}${preview ? '/preview' : ''}/waters${previewLink != null ? `?${PREVIEW_PARAM}=${encodeURIComponent(previewLink)}` : ''}`}
        waters={waters.map(w => ({ id: w.id, name: w.name, kind: w.kind, marker: w.marker }))}
      />
      <WaterSlider waters={waters} guides={guides} />
    </div>
  )
}
