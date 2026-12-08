'use client'

/**
 * The one photo lightbox of the site (design pass, tj 2026-12-08): every gallery opens in it — the
 * hero galleries of pages built from sections, the v2 offer page's photo cards (content blocks,
 * species) and its bento gallery (trips/experience-gallery.tsx).
 *
 * The older look, brought back from experience-gallery.tsx: the page blurred and darkened behind,
 * the photo alone in the middle with no frame around it (up to 92vw × 88vh), a counter at the top, arrows at the sides,
 * a row of thumbnails at the bottom. A click beside the photo closes it.
 *
 * Underneath it is Base UI's dialog: it traps focus, closes on Esc and returns focus to the trigger.
 * The caller owns the `Dialog` root (ui/dialog-root) and its trigger; this is what opens inside it.
 * Loaded on demand through ./photo-lightbox-loader — import that, not this file.
 */

import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import Image from 'next/image'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { SALMON } from './ui'

/** The backdrop: dark enough for any photo, with the page blurred through it (the old gallery's values). */
const BACKDROP = { background: 'rgba(3,8,15,0.94)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' } as const

/**
 * How much of the screen the photo takes (tj 2026-12-08, pass 2): up to 92vw × 88vh, proportions kept
 * (the width and height follow the photo; the max-* clamp both together, as object-fit: contain
 * would). On a phone the full width. With thumbnails the height leaves room for their row and the
 * counter. The width comes from a class (--lb-w), the heights from here.
 *
 * The photo is sized from its own proportions (read when it loads; 3:2 until then): its width is
 * min(screen width, height limit × width/height), its height follows. Not `width: auto` — that is
 * the file's natural size, and next/image never upscales, so a 1400 px original stayed 916 px wide
 * on a laptop.
 *
 * Full resolution: `sizes` is 92vw / 100vw, so the browser picks the srcset width that fills the
 * screen at its pixel density (and gets the original when the original is smaller) — not a thumbnail.
 */
const LIMITS = {
  '--lb-h': '88vh',
  '--lb-h-thumbs': 'min(88vh, calc(100vh - 136px))',
} as CSSProperties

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
  // width / height of each photo once it has loaded.
  const [ratios, setRatios] = useState<Record<string, number>>({})
  const ratio  = current != null ? (ratios[current] ?? 1.5) : 1.5
  const maxH   = count > 1 ? 'var(--lb-h-thumbs)' : 'var(--lb-h)'

  // A swipe on touch moves a photo (design pass 6): horizontal pans are ours (touch-action below).
  const swipe = useRef<{ x: number; y: number } | null>(null)
  function onPointerDown(event: PointerEvent) {
    if (event.pointerType === 'touch') swipe.current = { x: event.clientX, y: event.clientY }
  }
  function onPointerUp(event: PointerEvent) {
    const start = swipe.current
    swipe.current = null
    if (start == null || count < 2) return
    const dx = event.clientX - start.x
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(event.clientY - start.y)) step(dx < 0 ? 1 : -1)
  }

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
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { swipe.current = null }}
        className="fixed inset-0 z-[10001] touch-pan-y flex items-center justify-center outline-none [--lb-w:100vw] sm:[--lb-w:92vw]"
        style={LIMITS}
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
            sizes="(min-width: 640px) 92vw, 100vw"
            data-testid="lightbox-photo"
            className="relative block rounded-xl sm:rounded-3xl"
            onLoad={e => {
              const img = e.currentTarget
              if (img.naturalHeight > 0) setRatios(r => ({ ...r, [current]: img.naturalWidth / img.naturalHeight }))
            }}
            style={{ width: `min(var(--lb-w), calc(${maxH} * ${ratio}))`, height: 'auto', aspectRatio: String(ratio), objectFit: 'contain' }}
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
