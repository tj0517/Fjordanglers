'use client'

/**
 * Photo lists of a page built from sections opening the site's lightbox (design pass 4, tj
 * 2026-12-08) — one lightbox for the whole site (site/photo-lightbox, loaded after hydration):
 *
 *   GalleryCover  the first photo as a button over a card (a species card); "1 / n" on it when
 *                 there are more. A click opens them all, from the first.
 *   GalleryStrip  a row of photos (a trip card's pop-up) that moves by swipe, mouse drag, arrow keys
 *                 and side arrows; a click opens the lightbox at that photo.
 *
 * Photos, alt text and crop points come from the panel. An empty list draws nothing.
 */
import Image from 'next/image'
import { useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Images } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog-root'
import { PhotoLightbox, useLightboxIndex } from '@/components/site/photo-lightbox-loader'
import { LINE, Tag } from '@/components/site/ui'

export type GalleryPhoto = { url: string; alt: string; focus: string }

function useGallery(count: number) {
  const [open, setOpen] = useState(false)
  const lightbox = useLightboxIndex(count)
  return { open, setOpen, lightbox, openAt: (i: number) => { lightbox.go(i); setOpen(true) } }
}

export function GalleryCover({ photos, name, sizes, aspectRatio = '4 / 3' }: {
  photos: readonly GalleryPhoto[]
  /** What the photos are of: the button's name and the lightbox's alt text. */
  name: string
  sizes: string
  aspectRatio?: string
}) {
  const g = useGallery(photos.length)
  const first = photos[0]
  if (first == null) return null
  return (
    <Dialog open={g.open} onOpenChange={g.setOpen}>
      <button
        type="button"
        onClick={() => g.openAt(0)}
        aria-label={photos.length > 1 ? `${name} — show all ${photos.length} photos` : `${name} — show the photo`}
        data-testid="gallery-cover"
        className="relative block w-full cursor-zoom-in overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0A2E4D]"
        style={{ aspectRatio, background: LINE }}
      >
        <Image src={first.url} alt={first.alt} fill sizes={sizes} className="object-cover" style={{ objectPosition: first.focus }} />
        {photos.length > 1 && (
          <span className="absolute bottom-3 right-3">
            <Tag><span className="inline-flex items-center gap-1.5"><Images aria-hidden size={13} strokeWidth={2.2} />1 / {photos.length}</span></Tag>
          </span>
        )}
      </button>
      <PhotoLightbox title={name} name={name} photos={photos.map(p => p.url)} index={g.lightbox.index} step={g.lightbox.step} go={g.lightbox.go} />
    </Dialog>
  )
}

/**
 * The pop-up's gallery row (design pass 5): it moves by gesture — a swipe on touch (native scroll),
 * a drag with the mouse, the arrow keys when it has focus — and by the arrows on its sides. A click on
 * a photo (not the end of a drag) opens the lightbox at that photo.
 */
export function GalleryStrip({ photos, name }: { photos: readonly GalleryPhoto[]; name: string }) {
  const g = useGallery(photos.length)
  const row = useRef<HTMLUListElement>(null)
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [edges, setEdges] = useState({ start: true, end: photos.length <= 1 })

  const updateEdges = () => {
    const r = row.current
    if (r == null) return
    setEdges({ start: r.scrollLeft <= 2, end: r.scrollLeft + r.clientWidth >= r.scrollWidth - 2 })
  }
  const by = (dir: -1 | 1) => {
    const r = row.current
    if (r == null) return
    const item = r.querySelector('li')
    r.scrollBy?.({ left: dir * ((item?.clientWidth ?? r.clientWidth * 0.8) + 10), behavior: 'smooth' })
  }

  // Mouse drag: the row follows the pointer; snapping is off while it moves, back on at the end.
  const onPointerDown = (event: PointerEvent<HTMLUListElement>) => {
    const r = row.current
    if (event.pointerType !== 'mouse' || event.button !== 0 || r == null) return
    drag.current = { x: event.clientX, left: r.scrollLeft, moved: false }
    const move = (e: globalThis.PointerEvent) => {
      const d = drag.current
      if (d == null) return
      const dx = e.clientX - d.x
      if (!d.moved && Math.abs(dx) > 5) { d.moved = true; setDragging(true) }
      if (d.moved) r.scrollLeft = d.left - dx
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setDragging(false)
      // The click that ends a drag is not a click on a photo; the flag is read in onClickCapture.
      setTimeout(() => { drag.current = null }, 0)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  if (photos.length === 0) return null
  const many = photos.length > 1
  return (
    <Dialog open={g.open} onOpenChange={g.setOpen}>
      <div className="relative">
        <ul
          ref={row}
          tabIndex={many ? 0 : undefined}
          aria-label={many ? `${name} — photos, use the arrow keys to move` : undefined}
          onScroll={updateEdges}
          onPointerDown={onPointerDown}
          onClickCapture={e => { if (drag.current?.moved === true) { e.preventDefault(); e.stopPropagation() } }}
          onKeyDown={e => {
            if (e.key === 'ArrowLeft') { e.preventDefault(); by(-1) }
            if (e.key === 'ArrowRight') { e.preventDefault(); by(1) }
          }}
          className={`no-scrollbar m-0 flex list-none gap-2.5 overflow-x-auto rounded-xl p-0 outline-none focus-visible:ring-2 focus-visible:ring-[#0A2E4D] ${dragging ? 'cursor-grabbing select-none' : 'snap-x snap-mandatory cursor-grab'}`}
          data-testid="gallery-strip"
        >
          {photos.map((photo, i) => (
            <li key={`${i}-${photo.url}`} className={`flex-none snap-start ${many ? '' : 'w-full'}`}>
              <button
                type="button"
                onClick={() => g.openAt(i)}
                aria-label={`${name} — photo ${i + 1} of ${photos.length}`}
                className={`relative block overflow-hidden rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#0A2E4D] ${dragging ? 'cursor-grabbing' : 'cursor-zoom-in'}`}
                style={{ width: many ? 'clamp(220px, 62vw, 300px)' : '100%', aspectRatio: '4 / 3', background: LINE }}
              >
                <Image src={photo.url} alt={photo.alt} fill draggable={false} sizes="(min-width: 640px) 300px, 62vw" className="pointer-events-none object-cover" style={{ objectPosition: photo.focus }} />
              </button>
            </li>
          ))}
        </ul>
        {many && (
          <>
            <button type="button" aria-label="Previous photos" onClick={() => by(-1)} disabled={edges.start} className={`${arrow} left-2`}>
              <ChevronLeft aria-hidden size={18} />
            </button>
            <button type="button" aria-label="Next photos" onClick={() => by(1)} disabled={edges.end} className={`${arrow} right-2`}>
              <ChevronRight aria-hidden size={18} />
            </button>
          </>
        )}
      </div>
      <PhotoLightbox title={name} name={name} photos={photos.map(p => p.url)} index={g.lightbox.index} step={g.lightbox.step} go={g.lightbox.go} />
    </Dialog>
  )
}

const arrow =
  'absolute top-1/2 hidden h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-[#F3EDE4] text-[#0A2E4D] shadow-md outline-none transition-opacity hover:bg-[#0A2E4D] hover:text-white focus-visible:ring-2 focus-visible:ring-[#0A2E4D] disabled:pointer-events-none disabled:opacity-0 sm:flex'
