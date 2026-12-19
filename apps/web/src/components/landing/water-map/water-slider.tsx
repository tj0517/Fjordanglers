'use client'

/**
 * The waters under the map, as a slider (design pass, tj 2026-12-08; FA-7.05 had a grid of cards):
 * one card per water of the page, in the panel's order — its first photo (4:3, the kind of water on
 * it), the name, two lines of the description and, under a thin line, the guides who fish it (first
 * names only, PAGES.md rule 3). Every card is a cream 3D card (the page's cream, navy 3D edge — tj
 * 2026-12-08); the picked one lifts and gets a navy ring. Empty fields are not drawn:
 * a water with no photo has a text-only card, its kind next to the name (design pass 2).
 *
 * It works with the map through water-select.ts: a water picked on the map scrolls the slider to its
 * card and marks it; a click on a card centres it, marks it and lights the water up on the map. Each card's id is
 * `water-<id>`. The slider is plain HTML from the first paint (scroll-snap, arrow buttons), so it is
 * there even when the map cannot run.
 */
import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { LandingGuideRef } from '@fa/db/shared/landing/page'
import type { MapWaterKind, PageWater } from '@fa/db/shared/map/water'
import { INK, LINE, MUTED, NAVY, PAGE_BG, Tag } from '@/components/site/ui'
import { waterCardId } from './water-card-id'
import { onWaterSelect, selectWater } from './water-select'

const KIND_LABEL: Record<MapWaterKind, string> = { lake: 'Lake', river: 'River', stream: 'Stream' }

const arrow =
  'flex h-10 w-10 cursor-pointer items-center justify-center rounded-[10px] outline-none transition-colors hover:bg-[#0A2E4D] hover:text-white focus-visible:ring-2 focus-visible:ring-[#E67E50] disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[#0A2E4D]'

function reduceMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function WaterSlider({ waters, guides }: {
  waters: readonly PageWater[]
  guides: Record<string, LandingGuideRef>
}) {
  const track = useRef<HTMLUListElement>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [edges, setEdges] = useState({ start: true, end: waters.length <= 1 })

  // A water picked on the map or on its card: the slider centres the card (design pass 3: a click on a
  // card scrolls too, not only the arrows); the page itself does not move. A pick from the map also
  // moves the focus to the card.
  useEffect(() => onWaterSelect(({ id, from }) => {
    setPicked(id)
    const row = track.current
    const card = document.getElementById(waterCardId(id))
    if (row == null || card == null) return
    const left = card.offsetLeft - row.offsetLeft - (row.clientWidth - card.clientWidth) / 2
    row.scrollTo?.({ left, behavior: reduceMotion() ? 'auto' : 'smooth' })
    if (from === 'map') card.focus({ preventScroll: true })
  }), [])

  const updateEdges = () => {
    const row = track.current
    if (row == null) return
    setEdges({ start: row.scrollLeft <= 2, end: row.scrollLeft + row.clientWidth >= row.scrollWidth - 2 })
  }
  useEffect(updateEdges, [waters.length])

  const page = (dir: -1 | 1) => {
    const row = track.current
    if (row == null) return
    row.scrollBy?.({ left: dir * row.clientWidth * 0.8, behavior: reduceMotion() ? 'auto' : 'smooth' })
  }

  return (
    <div className="flex flex-col gap-3" data-testid="water-slider">
      {waters.length > 1 && (
        <div className="flex justify-end gap-2" style={{ color: NAVY }}>
          <button type="button" aria-label="Previous waters" onClick={() => page(-1)} disabled={edges.start} className={arrow} style={{ border: `1.5px solid ${NAVY}` }}>
            <ChevronLeft aria-hidden size={18} />
          </button>
          <button type="button" aria-label="Next waters" onClick={() => page(1)} disabled={edges.end} className={arrow} style={{ border: `1.5px solid ${NAVY}` }}>
            <ChevronRight aria-hidden size={18} />
          </button>
        </div>
      )}
      <ul
        ref={track}
        onScroll={updateEdges}
        className="no-scrollbar m-0 flex list-none snap-x snap-mandatory gap-4 overflow-x-auto px-1 pb-3 pt-2"
        aria-label="Waters on the map"
      >
        {waters.map(w => {
          const fishedBy = w.guideIds.flatMap(id => (guides[id] == null ? [] : [guides[id]]))
          const photo = w.photos[0]
          const on = picked === w.id
          return (
            <li
              key={w.id}
              id={waterCardId(w.id)}
              tabIndex={-1}
              data-picked={on || undefined}
              className={`b3d flex w-[80%] flex-none snap-center flex-col overflow-hidden outline-none transition-transform sm:w-[280px] ${on ? '-translate-y-1 outline-2 outline-offset-2 outline-[#0A2E4D]' : ''}`}
              style={{ background: PAGE_BG, borderRadius: 18, scrollMarginInline: 16, ...(on ? { outlineStyle: 'solid' } : {}) }}
            >
              <button
                type="button"
                onClick={() => selectWater({ id: w.id, from: 'card' })}
                aria-label={`${w.name} — show it on the map`}
                aria-pressed={on}
                className="flex h-full cursor-pointer flex-col text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E67E50]"
              >
                {photo != null ? (
                  <span className="relative block w-full" style={{ aspectRatio: '4 / 3', background: LINE }}>
                    <Image src={photo.url} alt={photo.alt} fill sizes="(min-width: 640px) 280px, 80vw" className="object-cover" style={{ objectPosition: photo.focus }} />
                    <span className="absolute bottom-3 left-3"><Tag>{KIND_LABEL[w.kind]}</Tag></span>
                  </span>
                ) : null}
                <span className="flex flex-1 flex-col gap-2" style={{ padding: '14px 16px 16px' }}>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="f-display" style={{ color: NAVY, fontWeight: 700, fontSize: 21, lineHeight: 1.15 }}>{w.name}</span>
                    {photo == null && <Tag tone="sand">{KIND_LABEL[w.kind]}</Tag>}
                  </span>
                  {w.description != null && (
                    <span className="f-body line-clamp-2 text-[14.5px]" style={{ color: INK, lineHeight: 1.5 }}>{w.description}</span>
                  )}
                  {fishedBy.length > 0 && (
                    <span className="f-body mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-2.5 text-[14px]" style={{ color: NAVY, borderTop: `1px solid ${LINE}` }}>
                      <span style={{ color: MUTED }}>Guides here</span>
                      {fishedBy.map(g => (
                        <span key={g.id} className="inline-flex items-center gap-1.5 font-semibold">
                          {g.photo != null && (
                            <span className="relative inline-block overflow-hidden rounded-full" style={{ width: 26, height: 26, background: LINE }}>
                              <Image src={g.photo} alt="" fill sizes="26px" className="object-cover" />
                            </span>
                          )}
                          {g.firstName}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
