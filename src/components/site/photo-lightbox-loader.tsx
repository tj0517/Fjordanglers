'use client'

/**
 * What every gallery imports for the site's lightbox (./photo-lightbox.tsx). The lightbox itself is
 * not part of the page's first-load JS (FA-1.92): it is fetched after hydration, and it renders
 * nothing until its dialog opens, so nothing on first paint waits for it.
 */

import { useState } from 'react'
import dynamic from 'next/dynamic'

export const PhotoLightbox = dynamic(
  () => import('./photo-lightbox').then(m => m.PhotoLightbox),
  { ssr: false },
)

/**
 * Which photo the lightbox shows. `reset()` goes in a "show all" trigger's onClick, so it opens at
 * the cover; `go(i)` opens at a given photo and serves the thumbnail row.
 */
export function useLightboxIndex(count: number) {
  const [index, setIndex] = useState(0)
  return {
    index,
    reset: () => setIndex(0),
    go:    (i: number) => setIndex(Math.min(Math.max(i, 0), Math.max(count - 1, 0))),
    step:  (by: number) => setIndex(current => (current + by + count) % count),
  }
}
