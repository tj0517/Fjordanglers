'use client'

/**
 * The one photo lightbox of the site (design pass, tj 2026-12-08): every gallery opens in it — the
 * hero galleries of pages built from sections, the v2 offer page's photo cards (content blocks,
 * species) and its bento gallery (trips/experience-gallery.tsx).
 *
 * The older look, brought back from experience-gallery.tsx: the page blurred and darkened behind,
 * the photo alone in the middle with no frame around it, a counter at the top, arrows at the sides,
 * a row of thumbnails at the bottom. A click beside the photo closes it.
 *
 * Underneath it is Base UI's dialog: it traps focus, closes on Esc and returns focus to the trigger.
 * The caller owns the `Dialog` root (ui/dialog-root) and its trigger; this is what opens inside it.
 * Loaded on demand through ./photo-lightbox-loader — import that, not this file.
 */

import { type KeyboardEvent } from 'react'
import Image from 'next/image'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { SALMON } from './ui'

/** The backdrop: dark enough for any photo, with the page blurred through it (the old gallery's values). */
const BACKDROP = { background: 'rgba(3,8,15,0.94)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' } as const

const iconButton =
  'flex cursor-pointer items-center justify-center rounded-[10px] text-white/60 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white'

export function PhotoLightbox({ title, name, photos, thumbs, index, step, go }: {
  /** The dialog's name for screen readers (not shown: the photo is alone on the screen). */
  title:  string
  /** What the photos are of, for the alt text: "<name> — photo 2 of 5". */
  name:   string
  photos: readonly string[]
  /** Smaller versions for the thumbnail row, same order; the photos themselves when omitted. */
  thumbs?: readonly string[]
  index:  number
  step:   (by: number) => void
  /** Jump to a photo (a thumbnail). */
  go:     (index: number) => void
}) {
  const count   = photos.length
  const current = photos[index] ?? photos[0] ?? null

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft')  { event.preventDefault(); step(-1) }
    if (event.key === 'ArrowRight') { event.preventDefault(); step(1) }
  }

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop className="fixed inset-0 z-[10000]" style={BACKDROP} />
      <DialogPrimitive.Popup
        data-testid="story-lightbox"
        onKeyDown={onKeyDown}
        className="fixed inset-0 z-[10001] flex items-center justify-center outline-none"
      >
        {/* Beside the photo: a click closes, as in the old gallery. Not a tab stop — Esc and the X do that. */}
        <DialogPrimitive.Close aria-hidden tabIndex={-1} className="absolute inset-0 cursor-default" />

        <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
        <span
          className="f-body absolute left-1/2 top-5 -translate-x-1/2 text-sm tabular-nums text-white/60"
          aria-live="polite"
          data-testid="story-lightbox-counter"
        >
          {index + 1} / {count}
        </span>
        <DialogPrimitive.Close aria-label="Close" className={`${iconButton} absolute right-5 top-4 h-10 w-10 rounded-full`}>
          <X aria-hidden size={18} strokeWidth={2} />
        </DialogPrimitive.Close>

        {current != null && (
          <Image
            key={current}
            src={current}
            alt={`${name} — photo ${index + 1} of ${count}`}
            width={1600}
            height={1067}
            sizes="min(90vw, 1200px)"
            className="relative block rounded-3xl"
            style={{ width: 'auto', height: 'auto', maxWidth: 'min(90vw, 1200px)', maxHeight: count > 1 ? '78vh' : '85vh' }}
          />
        )}

        {count > 1 && (
          <>
            <button type="button" aria-label="Previous photo" onClick={() => step(-1)} className={`${iconButton} absolute left-3 top-1/2 h-11 w-11 -translate-y-1/2 sm:left-4`}>
              <ChevronLeft aria-hidden size={22} strokeWidth={2} />
            </button>
            <button type="button" aria-label="Next photo" onClick={() => step(1)} className={`${iconButton} absolute right-3 top-1/2 h-11 w-11 -translate-y-1/2 sm:right-4`}>
              <ChevronRight aria-hidden size={22} strokeWidth={2} />
            </button>
            <div className="absolute bottom-5 left-1/2 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 gap-2 overflow-x-auto p-0.5" data-testid="lightbox-thumbs">
              {photos.map((photo, i) => (
                <button
                  key={`${i}-${photo}`}
                  type="button"
                  aria-label={`Photo ${i + 1}`}
                  aria-current={i === index || undefined}
                  onClick={() => go(i)}
                  className="relative flex-none cursor-pointer overflow-hidden rounded-lg transition-opacity outline-none focus-visible:ring-2 focus-visible:ring-white"
                  style={{ width: 52, height: 36, opacity: i === index ? 1 : 0.4, border: `2px solid ${i === index ? SALMON : 'transparent'}` }}
                >
                  <Image src={thumbs?.[i] ?? photo} alt="" fill sizes="52px" className="object-cover" />
                </button>
              ))}
            </div>
          </>
        )}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  )
}
