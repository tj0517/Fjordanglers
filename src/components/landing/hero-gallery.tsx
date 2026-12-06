'use client'

/**
 * The hero gallery of a page built from sections (FA-7.04, "Hero v2"): one large photo and four
 * small ones, "Show all photos" on the last, opening the v2 offer page's lightbox
 * (offer-photo-lightbox-loader — loaded after hydration). A phone shows the large photo with the
 * button on it. Photos, alt text and crop points come from the page's settings.
 */
import Image from 'next/image'
import { useState } from 'react'
import { Dialog } from '@/components/ui/dialog-root'
import { PhotoLightbox, useLightboxIndex } from '@/components/experience-v2/offer-photo-lightbox-loader'
import { CREAM, NAVY } from '@/components/site/ui'
import type { LandingPhoto } from '@/lib/landing/photo'

function ShowAll({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="f-body absolute bottom-3 right-3 inline-flex min-h-[40px] items-center rounded-[10px] px-4 text-[14px] font-bold"
      style={{ background: CREAM, color: NAVY, border: `1.5px solid ${NAVY}` }}
    >
      Show all photos
    </button>
  )
}

export function HeroGallery({ photos, title }: { photos: readonly LandingPhoto[]; title: string }) {
  const [open, setOpen] = useState(false)
  const lightbox = useLightboxIndex(photos.length)
  const first = photos[0]
  if (first == null) return null
  const small = photos.slice(1, 5)
  const openAll = () => { lightbox.reset(); setOpen(true) }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-4 md:grid-rows-2" style={{ height: 'clamp(260px, 42vw, 460px)' }} data-testid="hero-gallery">
        <div className={`relative overflow-hidden rounded-2xl ${small.length > 0 ? 'md:col-span-2 md:row-span-2' : 'md:col-span-4 md:row-span-2'}`}>
          <Image src={first.url} alt={first.alt} fill priority sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" style={{ objectPosition: first.focus }} />
          {photos.length > 1 && <span className="md:hidden"><ShowAll onClick={openAll} /></span>}
        </div>
        {small.map((photo, i) => (
          <div key={`${photo.path}-${i}`} className="relative hidden overflow-hidden rounded-2xl md:block">
            <Image src={photo.url} alt={photo.alt} fill sizes="25vw" className="object-cover" style={{ objectPosition: photo.focus }} />
            {i === small.length - 1 && <ShowAll onClick={openAll} />}
          </div>
        ))}
      </div>
      <PhotoLightbox title={title} name={title} photos={photos.map(p => p.url)} index={lightbox.index} step={lightbox.step} />
    </Dialog>
  )
}
