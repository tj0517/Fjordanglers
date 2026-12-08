'use client'

/**
 * Photo lists of a page built from sections opening the site's lightbox (design pass 4, tj
 * 2026-12-08) — one lightbox for the whole site (site/photo-lightbox, loaded after hydration):
 *
 *   GalleryCover  the first photo as a button over a card (a species card); "1 / n" on it when
 *                 there are more. A click opens them all, from the first.
 *   GalleryStrip  a row of photos (a trip card's pop-up); a click opens the lightbox at that photo.
 *
 * Photos, alt text and crop points come from the panel. An empty list draws nothing.
 */
import Image from 'next/image'
import { useState } from 'react'
import { Images } from 'lucide-react'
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

export function GalleryStrip({ photos, name }: { photos: readonly GalleryPhoto[]; name: string }) {
  const g = useGallery(photos.length)
  if (photos.length === 0) return null
  return (
    <Dialog open={g.open} onOpenChange={g.setOpen}>
      <ul className="no-scrollbar m-0 flex list-none snap-x gap-2.5 overflow-x-auto p-0" data-testid="gallery-strip">
        {photos.map((photo, i) => (
          <li key={`${i}-${photo.url}`} className={`flex-none snap-start ${photos.length === 1 ? 'w-full' : ''}`}>
            <button
              type="button"
              onClick={() => g.openAt(i)}
              aria-label={`${name} — photo ${i + 1} of ${photos.length}`}
              className="relative block cursor-zoom-in overflow-hidden rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#0A2E4D]"
              style={{ width: photos.length === 1 ? '100%' : 'clamp(180px, 38vw, 260px)', aspectRatio: '4 / 3', background: LINE }}
            >
              <Image src={photo.url} alt={photo.alt} fill sizes="(min-width: 640px) 260px, 40vw" className="object-cover" style={{ objectPosition: photo.focus }} />
            </button>
          </li>
        ))}
      </ul>
      <PhotoLightbox title={name} name={name} photos={photos.map(p => p.url)} index={g.lightbox.index} step={g.lightbox.step} go={g.lightbox.go} />
    </Dialog>
  )
}
