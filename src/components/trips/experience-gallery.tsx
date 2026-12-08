'use client'

import Image from 'next/image'
import { useState } from 'react'
import { heroFull, cardThumb, gallerySlide } from '@/lib/image'
import { LayoutGrid, ChevronLeft, ChevronRight } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog-root'
import { PhotoLightbox, useLightboxIndex } from '@/components/site/photo-lightbox-loader'

interface GalleryImage {
  id: string
  url: string
  is_cover: boolean
}

interface Props {
  images: GalleryImage[]
  title: string
  topMobile?: boolean    // full-bleed top carousel for mobile hero
  square?: boolean       // remove rounded corners + bottom margin (for full-bleed top placement)
  mobileHeight?: string  // CSS height override for topMobile mode (default: clamp(280px,42svh,440px))
  /**
   * The breakpoint the caller's wrapper shows this instance at (`md:hidden` → 'mobile',
   * `hidden md:block` → 'desktop'). The layout for the other breakpoint is then not rendered: it could
   * never be seen, yet its eager images would still download. Omit when the instance shows at every width.
   */
  visibleAt?: 'mobile' | 'desktop'
}

export function ExperienceGallery({ images, title, topMobile = false, square = false, mobileHeight, visibleAt }: Props) {
  const [current, setCurrent] = useState(0)
  const [lightboxOpen, setLightboxOpen] = useState(false)

  const sorted = [...images].sort((a, b) => {
    if (a.is_cover && !b.is_cover) return -1
    if (!a.is_cover && b.is_cover) return 1
    return 0
  })

  const slidePrev = () => setCurrent(i => (i - 1 + sorted.length) % sorted.length)
  const slideNext = () => setCurrent(i => (i + 1) % sorted.length)

  // The site's lightbox (site/photo-lightbox.tsx): it handles the arrow keys, Esc and focus itself.
  const lightbox = useLightboxIndex(sorted.length)
  const openAt = (i: number) => { lightbox.go(i); setLightboxOpen(true) }

  if (sorted.length === 0) return null

  // Bento slots: cover + up to 4 secondary
  const cover     = sorted[0]
  const secondary = sorted.slice(1, 5)
  const hasMore   = sorted.length > 5

  return (
    <>
      {/* ─── TOP-MOBILE CAROUSEL (full-bleed, topMobile mode) ───────── */}
      {topMobile && (
        <div className="select-none">
          <div
            className="relative overflow-hidden"
            style={{ height: mobileHeight ?? '100vw', background: '#07111C' }}
          >
            <button
              className="w-full h-full block"
              onClick={() => openAt(current)}
              aria-label="Open photo"
            >
              <Image
                src={heroFull(sorted[current].url) ?? sorted[current].url}
                alt={`${title} — photo ${current + 1}`}
                fill
                sizes="100vw"
                className="object-cover"
                // The offer page's LCP image on phones: the page's one high-priority fetch (FA-1.92, tj D3 a).
                // `priority` alone only preloads — Next 16 sends fetchpriority only from this prop.
                preload
                fetchPriority="high"
              />
            </button>

            {/* Gradient fade at bottom for counter legibility */}
            <div
              className="absolute inset-x-0 bottom-0 pointer-events-none"
              style={{
                height: '60px',
                background: 'linear-gradient(to top, rgba(0,0,0,0.38) 0%, transparent 100%)',
              }}
            />

            {sorted.length > 1 && (
              <>
                <button
                  onClick={e => { e.stopPropagation(); slidePrev() }}
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-[7px] flex items-center justify-center"
                  style={{ background: 'rgba(243,237,228,0.92)', color: '#0A2E4D', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}
                  aria-label="Previous photo"
                >
                  <ChevronLeft size={16} strokeWidth={2} />
                </button>
                <button
                  onClick={e => { e.stopPropagation(); slideNext() }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-[7px] flex items-center justify-center"
                  style={{ background: 'rgba(243,237,228,0.92)', color: '#0A2E4D', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}
                  aria-label="Next photo"
                >
                  <ChevronRight size={16} strokeWidth={2} />
                </button>

                {/* Photo counter — bottom-right */}
                <div
                  className="absolute bottom-3 right-3 text-xs font-semibold px-2.5 py-1 rounded-full f-body pointer-events-none"
                  style={{ background: 'rgba(0,0,0,0.46)', color: 'rgba(255,255,255,0.92)', backdropFilter: 'blur(6px)' }}
                >
                  {current + 1} / {sorted.length}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ─── DESKTOP BENTO GRID ────────────────────────────────────── */}
      {visibleAt !== 'mobile' && <div className={`hidden md:block select-none${square ? '' : ' mb-8'}`}>
        <div
          className={`overflow-hidden${square ? '' : ' rounded-3xl'}`}
          style={{
            display: 'grid',
            gridTemplateColumns: secondary.length === 0 ? '1fr' : secondary.length <= 2 ? '2fr 1fr' : '2fr 1fr 1fr',
            gridTemplateRows: secondary.length <= 1 ? '460px' : '230px 230px',
            gap: '4px',
            height: '460px',
          }}
        >
          {/* Cover — always spans both rows */}
          <button
            className="relative overflow-hidden group"
            style={{ gridRow: secondary.length <= 1 ? '1' : '1 / 3' }}
            onClick={() => openAt(0)}
            aria-label="Open photo"
          >
            <Image
              src={heroFull(cover.url) ?? cover.url}
              alt={`${title} — cover photo`}
              fill
              sizes="(min-width: 1280px) 850px, (min-width: 768px) 60vw, 100vw"
              className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
              priority
            />
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
          </button>

          {/* Secondary images */}
          {secondary.map((img, i) => {
            const isLast = i === secondary.length - 1 && (hasMore || sorted.length > 5)
            return (
              <button
                key={img.id}
                className="relative overflow-hidden group"
                onClick={() => openAt(i + 1)}
                aria-label={`Open photo ${i + 2}`}
              >
                <Image
                  src={cardThumb(img.url) ?? img.url}
                  alt={`${title} — photo ${i + 2}`}
                  fill
                  sizes="(min-width: 1280px) 280px, (min-width: 768px) 22vw, 50vw"
                  className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
                {/* "Show all" overlay on last tile */}
                {isLast && (
                  <div className="absolute inset-0 flex items-center justify-center"
                    style={{ background: 'rgba(10,46,77,0.55)', backdropFilter: 'blur(2px)' }}>
                    <span className="flex items-center gap-2 text-white font-semibold text-[13px] f-body">
                      <LayoutGrid size={16} strokeWidth={2} />
                      All {sorted.length} photos
                    </span>
                  </div>
                )}
              </button>
            )
          })}
        </div>
      </div>}

      {/* ─── MOBILE CAROUSEL ───────────────────────────────────────── */}
      {!topMobile && visibleAt !== 'desktop' && <div className="md:hidden mb-8 select-none">

        {/* Main slide */}
        <div className="relative overflow-hidden rounded-3xl mb-3" style={{ height: '300px' }}>
          <button
            className="w-full h-full block group"
            onClick={() => openAt(current)}
            aria-label="Open photo"
          >
            <Image
              src={heroFull(sorted[current].url) ?? sorted[current].url}
              alt={`${title} — photo ${current + 1}`}
              fill
              sizes="100vw"
              className="object-cover"
              priority
            />
          </button>

          {sorted.length > 1 && (
            <>
              <button
                onClick={e => { e.stopPropagation(); slidePrev() }}
                className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-[8px] flex items-center justify-center"
                style={{ background: 'rgba(255,255,255,0.92)', color: '#0A2E4D' }}
                aria-label="Previous photo"
              >
                <ChevronLeft size={14} strokeWidth={2.5} />
              </button>
              <button
                onClick={e => { e.stopPropagation(); slideNext() }}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-[8px] flex items-center justify-center"
                style={{ background: 'rgba(255,255,255,0.92)', color: '#0A2E4D' }}
                aria-label="Next photo"
              >
                <ChevronRight size={14} strokeWidth={2.5} />
              </button>
            </>
          )}

          <div
            className="absolute bottom-3 left-3 text-xs font-semibold px-3 py-1.5 rounded-full f-body"
            style={{ background: 'rgba(0,0,0,0.52)', color: 'rgba(255,255,255,0.9)', backdropFilter: 'blur(6px)' }}
          >
            {current + 1} / {sorted.length}
          </div>
        </div>

      </div>}

      {/* ─── LIGHTBOX ──────────────────────────────────────────────── */}
      <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
        <PhotoLightbox
          title={title}
          name={title}
          photos={sorted.map(img => gallerySlide(img.url) ?? img.url)}
          thumbs={sorted.map(img => cardThumb(img.url) ?? img.url)}
          index={lightbox.index}
          step={lightbox.step}
          go={lightbox.go}
        />
      </Dialog>
    </>
  )
}
