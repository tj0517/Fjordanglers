'use client'

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { MapPin, Menu } from 'lucide-react'
import { CountryFlag } from '@/components/ui/country-flag'
import ExpPageMapWrapper from './exp-page-map-wrapper'
import { fetchGeoExpPages } from './exp-page-geo-action'
import type { MapBounds } from './exp-page-map-view'
import { formatCents, formatPrice } from '@/lib/format-price'
import type { ExpPage } from '@/components/trips/exp-page'
import { TripCard, type TripCardData } from '@/components/site/trip-card'
import type { TripsCountryCard } from '@/lib/supabase/trips-queries'
import { landingPagePath } from '@/lib/landing/page'
import { COUNTRIES } from '@/lib/countries'
import type { MapRegion } from './exp-page-map-view'

/**
 * The list photo's `sizes` (tj, 2026-11-29: thumbnails were pixelated). The shared card says 280px on a
 * wide screen, but here the list fills the left half: from 1280px two columns (half minus lg padding
 * 2×56 and the 28px gap, halved), 1024–1279 one column (half minus 2×56), 768–1023 one column (half
 * minus 2×32); below 768 the mobile list: two columns from 640 (padding 2×24, gap 28), else one (2×20).
 * Each width is ×1.6 because the photo box is 8:7 with object-cover: a 16:9 photo is scaled to the
 * box's height and needs ~1.56× its width.
 */
export const TRIPS_LIST_PHOTO_SIZES = [
  '(min-width: 1280px) calc((25vw - 70px) * 1.6)',
  '(min-width: 1024px) calc((50vw - 112px) * 1.6)',
  '(min-width: 768px) calc((50vw - 64px) * 1.6)',
  '(min-width: 640px) calc((50vw - 38px) * 1.6)',
  'calc((100vw - 40px) * 1.6)',
].join(', ')

/** A page as the site's one trip card draws it: the first gallery photo, else the hero (as on the hub). */
function tripCard(page: ExpPage): TripCardData {
  const gallery = (page.gallery_image_urls as string[] | null) ?? []
  return {
    slug:      page.slug,
    name:      page.experience_name,
    region:    page.region,
    cover:     gallery[0] ?? page.hero_image_url,
    species:   (page.target_species as string[] | null) ?? [],
    priceText: formatPrice({ priceFrom: page.price_from, priceType: page.price_type, currency: page.currency }),
  }
}

/** The country's name as the site writes it ("iceland" → "Iceland"). */
function countryName(country: string): string {
  return COUNTRIES.find(c => c.toLowerCase() === country) ?? country
}

/**
 * A country card (FA-7.09): its page's title, description and first hero photo from the panel; the
 * one word of our own is the tag on the photo ("All of Iceland"). Species and "from" price as on every
 * other card (tj 2026-12-14), summed up from the page's own trip cards: their species, and the lowest
 * price with its unit ("from $1,200 / 2 anglers").
 */
function countryTripCard(card: TripsCountryCard): TripCardData {
  return {
    slug:        '',
    name:        card.title,
    region:      '',
    cover:       card.photo?.url ?? null,
    species:     card.species,
    priceText:   card.price == null ? '' : `from ${formatCents(card.price.cents, card.price.currency)}${card.price.unit == null ? '' : ` ${card.price.unit}`}`,
    href:        landingPagePath(card.hubSlug, card.slug),
    tags:        [`All of ${countryName(card.country)}`],
    description: card.description,
  }
}

/** The country's area on the map: its outline, leading to its page. */
function countryRegion(card: TripsCountryCard): MapRegion | null {
  if (card.outline == null) return null
  return { key: card.country, href: landingPagePath(card.hubSlug, card.slug), label: `All of ${countryName(card.country)}`, title: card.title, outline: card.outline, pin: card.pin }
}

// ─── Bounds helper ────────────────────────────────────────────────────────────

function isInBounds(page: ExpPage, b: MapBounds): boolean {
  // Primary pin
  if (page.location_lat != null && page.location_lng != null) {
    if (
      page.location_lat >= b.south && page.location_lat <= b.north &&
      page.location_lng >= b.west  && page.location_lng <= b.east
    ) return true
  }
  // Area polygon vertices
  const area = page.location_area as import('geojson').Polygon | null
  if (area?.coordinates?.[0]) {
    if (area.coordinates[0].some(([lng, lat]) =>
      lat >= b.south && lat <= b.north && lng >= b.west && lng <= b.east
    )) return true
  }
  // Named spots
  const spots = page.location_spots as Array<{ lat: number; lng: number }> | null
  if (spots) {
    if (spots.some(s => s.lat >= b.south && s.lat <= b.north && s.lng >= b.west && s.lng <= b.east)) return true
  }
  return false
}

/** Does the map's view show any part of the country's outline (its bounding box)? */
function cardInBounds(card: TripsCountryCard, b: MapBounds): boolean {
  const ring = card.outline?.coordinates[0]
  if (ring == null || ring.length === 0) return false
  const lngs = ring.map(([lng]) => lng)
  const lats = ring.map(([, lat]) => lat)
  return Math.min(...lats) <= b.north && Math.max(...lats) >= b.south && Math.min(...lngs) <= b.east && Math.max(...lngs) >= b.west
}

// ─── Props ────────────────────────────────────────────────────────────────────

type Props = {
  initialPages: ExpPage[]
  initialTotal: number
  paginationNode: React.ReactNode
  filterKey: string
  /** FA-7.09: the countries shown as one card and one area (unfiltered listing only). */
  countryCards: TripsCountryCard[]
  /** The cards lead the grid on page 1 only; the areas are on the map on every page. */
  cardsInList: boolean
}

// ─── Mobile bottom-sheet compact card ─────────────────────────────────────────

function SheetCard({
  page,
  selected,
  onClick,
}: {
  page: ExpPage
  selected: boolean
  onClick: () => void
}) {
  const gallery = (page.gallery_image_urls as string[] | null) ?? []
  const coverUrl = gallery[0] ?? page.hero_image_url
  const [hovered, setHovered] = useState(false)
  const active = selected || hovered

  return (
    <Link
      href={`/experiences/${page.slug}`}
      onClick={onClick}
      className="group flex-shrink-0 text-left transition-transform duration-200 active:scale-[0.98]"
      style={{ width: 'min(248px, 80vw)' }}
      aria-label={page.experience_name}
    >
      <div
        className="overflow-hidden transition-all duration-200 group-hover:-translate-y-1"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          borderRadius: '16px',
          background: '#FDFAF7',
          border: active ? '2px solid #E67E50' : '1px solid rgba(10,46,77,0.09)',
          boxShadow: active
            ? '0 8px 28px rgba(230,126,80,0.30)'
            : '0 2px 12px rgba(10,46,77,0.07)',
        }}
      >
        {/* Image */}
        <div className="relative overflow-hidden" style={{ height: '130px' }}>
          {coverUrl != null ? (
            <Image
              src={coverUrl}
              alt={page.experience_name}
              fill
              sizes="248px"
              className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            />
          ) : (
            <div className="w-full h-full" style={{ background: '#EDE6DB' }} />
          )}
        </div>

        {/* Info */}
        <div className="px-3.5 pt-3 pb-3.5">
          <p
            className="font-semibold text-[13px] leading-snug line-clamp-1 f-body mb-1"
            style={{ color: '#0A2E4D' }}
          >
            {page.experience_name}
          </p>

          {/* Location — one line */}
          <div className="flex items-center gap-1 overflow-hidden">
            <span className="flex-shrink-0"><CountryFlag country={page.country} size={12} /></span>
            <p className="text-[11px] f-body truncate min-w-0" style={{ color: 'rgba(10,46,77,0.5)' }}>
              {page.region}, {page.country}
            </p>
          </div>

          {/* Price */}
          <div className="flex items-center mt-2.5">
            <span className="text-[13px] font-bold f-display" style={{ color: '#0A2E4D' }}>
              {formatPrice({ priceFrom: page.price_from, priceType: page.price_type, currency: page.currency })}
            </span>
          </div>
        </div>
      </div>
    </Link>
  )
}

// ─── Empty state ──────────────────────────────────────────────────────────────

function EmptyState({ isFiltered, onClear }: { isFiltered: boolean; onClear: () => void }) {
  return (
    <div
      className="flex flex-col items-center justify-center"
      style={{
        borderRadius: '20px',
        background: '#FDFAF7',
        border: '1px solid rgba(10,46,77,0.07)',
        minHeight: '340px',
      }}
    >
      <p
        className="font-bold f-display mb-3 text-center"
        style={{ fontSize: '44px', color: 'rgba(10,46,77,0.05)', fontStyle: 'italic' }}
      >
        No experiences found
      </p>
      <p className="text-sm mb-6 f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>
        {isFiltered ? 'Pan or zoom the map to find experiences.' : 'Check back soon — new trips are added regularly.'}
      </p>
      {isFiltered && (
        <button
          onClick={onClear}
          className="text-white text-sm font-semibold px-6 py-3 rounded-full hover:brightness-110 f-body"
          style={{ background: '#E67E50' }}
        >
          Clear map filter
        </button>
      )}
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function ExpPageMapSection({
  initialPages,
  initialTotal,
  paginationNode,
  filterKey,
  countryCards,
  cardsInList,
}: Props) {
  const [bounds, setBounds]             = useState<MapBounds | null>(null)
  const [isDesktop, setIsDesktop]       = useState(false)
  const [mobileView, setMobileView]     = useState<'list' | 'map'>('list')
  const [hoveredPageId, setHoveredPageId] = useState<string | null>(null)
  const sheetScrollRef                  = useRef<HTMLDivElement>(null)

  // ── Lazy geo data ──────────────────────────────────────────────────────────
  const [geoPages, setGeoPages]       = useState<ExpPage[]>([])
  const [geoLoading, setGeoLoading]   = useState(false)
  const geoLoadedForKey               = useRef<string | null>(null)

  // Shuffle geo data once when it arrives
  const shuffledGeoPages = useMemo(() => {
    if (geoPages.length === 0) return []
    const arr = [...geoPages]
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[arr[i], arr[j]] = [arr[j], arr[i]]
    }
    return arr
  }, [geoPages])

  const loadGeoData = useCallback(async () => {
    if (geoLoadedForKey.current === filterKey) return
    geoLoadedForKey.current = filterKey
    setGeoLoading(true)
    try {
      const data = await fetchGeoExpPages()
      setGeoPages(data)
    } catch (err) {
      console.error('[ExpPageMapSection] geo fetch failed:', err)
      geoLoadedForKey.current = null
    } finally {
      setGeoLoading(false)
    }
  }, [filterKey])

  // ── Detect desktop ─────────────────────────────────────────────────────────
  useEffect(() => {
    const desktop = window.innerWidth >= 768
    setIsDesktop(desktop)
    if (desktop) void loadGeoData()
    const check = () => setIsDesktop(window.innerWidth >= 768)
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Reset on filter change ─────────────────────────────────────────────────
  const prevFilterKey = useRef(filterKey)
  useEffect(() => {
    if (prevFilterKey.current === filterKey) return
    prevFilterKey.current = filterKey
    setBounds(null)
    setGeoPages([])
    geoLoadedForKey.current = null
    if (isDesktop || mobileView === 'map') void loadGeoData()
  }, [filterKey, isDesktop, mobileView, loadGeoData])

  // ── Clear bounds when switching to mobile list ─────────────────────────────
  useEffect(() => {
    if (!isDesktop && mobileView === 'list') setBounds(null)
  }, [isDesktop, mobileView])

  const hasServerFilters = filterKey !== ''

  const countries = useMemo(() => {
    const sp = new URLSearchParams(filterKey)
    return sp.get('country')?.split(',').filter(Boolean) ?? []
  }, [filterKey])

  const mapPinPages = geoPages.length > 0 ? shuffledGeoPages : initialPages.filter(p => p.location_lat != null)
  const useViewportFilter = bounds != null && !hasServerFilters && (isDesktop || mobileView === 'map') && geoPages.length > 0

  const visiblePages = useViewportFilter
    ? shuffledGeoPages.filter(p => isInBounds(p, bounds!))
    : initialPages

  // FA-7.09: with the map filtering by view, a country card stays while its outline is in view.
  const listedCards = useViewportFilter
    ? countryCards.filter(c => cardInBounds(c, bounds!))
    : cardsInList ? countryCards : []
  const mapRegions = useMemo(() => countryCards.flatMap(c => countryRegion(c) ?? []), [countryCards])

  const visibleCount = useViewportFilter ? visiblePages.length : initialTotal
  const isFiltered   = useViewportFilter

  const handlePinClick = useCallback((id: string) => {
    setHoveredPageId(prev => prev === id ? null : id)
    if (!isDesktop && sheetScrollRef.current) {
      const idx = visiblePages.findIndex(p => p.id === id)
      if (idx >= 0) {
        const CARD_W = Math.min(248, Math.round(window.innerWidth * 0.8)) + 12
        sheetScrollRef.current.scrollTo({ left: idx * CARD_W, behavior: 'smooth' })
      }
    }
  }, [isDesktop, visiblePages])

  // ─── DESKTOP layout ─────────────────────────────────────────────────────────

  if (isDesktop) {
    return (
      <>
        <div className="flex items-start">

          <main
            className="w-full md:w-1/2 px-4 sm:px-8 lg:px-14 py-7"
            style={{ minHeight: 'calc(100dvh - 72px)' }}
          >
            <div className="flex items-center gap-2 mb-5">
              <p className="text-xs font-medium f-body" style={{ color: 'rgba(10,46,77,0.6)' }}>
                <span className="font-bold" style={{ color: '#0A2E4D' }}>{visibleCount}</span>
                {isFiltered ? ' in this area' : ` experience${visibleCount !== 1 ? 's' : ''} found`}
              </p>
              {isFiltered && (
                <button
                  onClick={() => setBounds(null)}
                  className="text-[11px] font-semibold f-body px-2.5 py-0.5 rounded-full transition-opacity hover:opacity-70"
                  style={{ background: 'rgba(230,126,80,0.12)', color: '#E67E50' }}
                >
                  Clear map filter ✕
                </button>
              )}
            </div>

            {visiblePages.length === 0 && listedCards.length === 0 ? (
              <EmptyState isFiltered={isFiltered} onClear={() => setBounds(null)} />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-x-7 gap-y-10 xl:grid-cols-2">
                  {listedCards.map((card, idx) => (
                    <div key={`country-${card.country}`} className="flex min-w-0 flex-col" data-testid="trips-country-card">
                      <TripCard trip={countryTripCard(card)} priority={idx < 4} sizes={TRIPS_LIST_PHOTO_SIZES} />
                    </div>
                  ))}
                  {visiblePages.map((page, idx) => (
                    <div
                      key={page.id}
                      className="flex min-w-0 flex-col"
                      onMouseEnter={() => setHoveredPageId(page.id)}
                      onMouseLeave={() => setHoveredPageId(null)}
                    >
                      <TripCard trip={tripCard(page)} priority={idx < 4} sizes={TRIPS_LIST_PHOTO_SIZES} />
                    </div>
                  ))}
                </div>
                {!isFiltered && paginationNode}
              </>
            )}
          </main>

          <aside
            className="hidden md:block flex-shrink-0 md:w-1/2"
            style={{
              position: 'sticky',
              top: '72px',
              height: 'calc(100dvh - 72px)',
              padding: '12px 16px 12px 0',
            }}
          >
            <div className="w-full h-full overflow-hidden" style={{ borderRadius: '20px', isolation: 'isolate' }}>
              <ExpPageMapWrapper
                pages={mapPinPages}
                onBoundsChange={setBounds}
                hoveredPageId={hoveredPageId}
                onPinClick={handlePinClick}
                countries={countries}
                regions={mapRegions}
              />
            </div>
          </aside>

        </div>

      </>
    )
  }

  // ─── MOBILE MAP view ─────────────────────────────────────────────────────────

  if (mobileView === 'map') {
    const SHEET_H = Math.min(290, Math.round(window.innerHeight * 0.45))

    return (
      <div
        className="relative overflow-hidden"
        style={{ height: 'calc(100dvh - var(--nav-h, 120px))', isolation: 'isolate' }}
      >
        <div className="absolute inset-0" style={{ bottom: `${SHEET_H}px` }}>
          <ExpPageMapWrapper
            pages={mapPinPages}
            onBoundsChange={setBounds}
            hoveredPageId={hoveredPageId}
            onPinClick={handlePinClick}
            showPopups={false}
            countries={countries}
            regions={mapRegions}
          />
        </div>

        {/* "Show list" pill */}
        <button
          onClick={() => setMobileView('list')}
          className="absolute top-3 right-3 z-[500] flex items-center gap-1.5 text-[13px] font-semibold px-4 py-2.5 rounded-full f-body"
          style={{ background: '#fff', color: '#0A2E4D', boxShadow: '0 2px 16px rgba(10,46,77,0.18)' }}
        >
          <Menu size={14} aria-hidden="true" />
          Show list
        </button>

        {/* Bottom sheet */}
        <div
          className="absolute inset-x-0 bottom-0 z-[400]"
          style={{
            height: `${SHEET_H}px`,
            borderRadius: '20px 20px 0 0',
            background: '#F3EDE4',
            boxShadow: '0 -4px 24px rgba(10,46,77,0.12)',
          }}
        >
          <div className="flex justify-center pt-3 pb-2">
            <div className="w-10 h-[5px] rounded-full" style={{ background: 'rgba(10,46,77,0.14)' }} />
          </div>

          <div className="flex items-center gap-2 px-5 mb-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>
              {isFiltered
                ? <><span style={{ color: '#0A2E4D' }}>{visibleCount}</span> in this area</>
                : <>{initialTotal} experience{initialTotal !== 1 ? 's' : ''}</>
              }
            </p>
            {isFiltered && (
              <button
                onClick={() => setBounds(null)}
                className="text-[10px] font-semibold f-body px-2 py-0.5 rounded-full"
                style={{ background: 'rgba(230,126,80,0.12)', color: '#E67E50' }}
              >
                Clear ✕
              </button>
            )}
            {geoLoading && (
              <span className="text-[10px] f-body" style={{ color: 'rgba(10,46,77,0.35)' }}>
                Loading all pins…
              </span>
            )}
          </div>

          <div
            ref={sheetScrollRef}
            className="flex gap-3 overflow-x-auto"
            style={{ paddingLeft: '20px', paddingRight: '20px', paddingBottom: '20px', scrollbarWidth: 'none' } as React.CSSProperties}
          >
            {visiblePages.length === 0 ? (
              <div className="flex items-center justify-center w-full py-6">
                <p className="text-[13px] f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>
                  No experiences in this area — pan or zoom
                </p>
              </div>
            ) : (
              visiblePages.map(page => (
                <SheetCard
                  key={page.id}
                  page={page}
                  selected={hoveredPageId === page.id}
                  onClick={() => handlePinClick(page.id)}
                />
              ))
            )}

            {!isFiltered && initialTotal > initialPages.length && (
              <Link
                href="/trips"
                className="flex-shrink-0 flex items-center justify-center text-sm font-semibold f-body rounded-2xl"
                style={{
                  width: '120px',
                  background: 'rgba(10,46,77,0.06)',
                  color: 'rgba(10,46,77,0.55)',
                  border: '1px solid rgba(10,46,77,0.08)',
                }}
              >
                +{initialTotal - initialPages.length} more →
              </Link>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ─── MOBILE LIST view ─────────────────────────────────────────────────────────

  return (
    <main className="px-5 sm:px-6 py-6 pb-28">

      <p className="text-xs font-medium f-body mb-5" style={{ color: 'rgba(10,46,77,0.6)' }}>
        <span className="font-bold" style={{ color: '#0A2E4D' }}>{initialTotal}</span>
        {' '}experience{initialTotal !== 1 ? 's' : ''} found
      </p>

      {initialPages.length === 0 && listedCards.length === 0 ? (
        <EmptyState isFiltered={false} onClear={() => {}} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-x-7 gap-y-10 sm:grid-cols-2">
            {listedCards.map((card, idx) => (
              <div key={`country-${card.country}`} className="flex min-w-0 flex-col" data-testid="trips-country-card">
                <TripCard trip={countryTripCard(card)} priority={idx < 3} sizes={TRIPS_LIST_PHOTO_SIZES} />
              </div>
            ))}
            {initialPages.map((page, idx) => (
              <TripCard key={page.id} trip={tripCard(page)} priority={idx < 3} sizes={TRIPS_LIST_PHOTO_SIZES} />
            ))}
          </div>
          {paginationNode}
        </>
      )}

      {/* Floating "Map" FAB */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[300]">
        <button
          onClick={() => {
            setMobileView('map')
            void loadGeoData()
          }}
          className="flex items-center gap-2 text-[14px] font-semibold px-6 py-3.5 rounded-full f-body"
          style={{ background: '#0A2E4D', color: '#fff', boxShadow: '0 6px 28px rgba(10,46,77,0.38)' }}
        >
          <MapPin size={16} aria-hidden="true" />
          Map
        </button>
      </div>

    </main>
  )
}
