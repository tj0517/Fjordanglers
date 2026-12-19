'use client'

import dynamic from 'next/dynamic'
import type { ExpPage } from '@fa/db/shared/trips/exp-page'
import type { MapBounds, MapRegion } from './exp-page-map-view'

const ExpPageMapView = dynamic(() => import('./exp-page-map-view'), {
  ssr: false,
  loading: () => (
    <div
      className="w-full h-full"
      style={{ background: 'linear-gradient(135deg, #E8EDF0 0%, #D4DDE3 100%)' }}
    />
  ),
})

export default function ExpPageMapWrapper({
  pages,
  onBoundsChange,
  hoveredPageId,
  onPinClick,
  showPopups,
  countries,
  interactive,
  regions,
}: {
  pages: ExpPage[]
  onBoundsChange?: (bounds: MapBounds) => void
  hoveredPageId?: string | null
  onPinClick?: (id: string) => void
  showPopups?: boolean
  countries?: string[]
  interactive?: boolean
  regions?: MapRegion[]
}) {
  return (
    <ExpPageMapView
      pages={pages}
      onBoundsChange={onBoundsChange}
      hoveredPageId={hoveredPageId}
      onPinClick={onPinClick}
      showPopups={showPopups}
      countries={countries}
      interactive={interactive}
      regions={regions}
    />
  )
}
