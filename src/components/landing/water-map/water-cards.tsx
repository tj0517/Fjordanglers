/**
 * The water cards under the water map (FA-7.05): one per water of the page, in the panel's order —
 * name, what it is, the short description, its photos and the guides who fish it (first names only,
 * PAGES.md rule 3). Each card's id is `water-<id>`: a marker on the map scrolls its card into view.
 * Empty fields are not drawn (PAGES.md). Server component — no map code.
 */
import Image from 'next/image'
import type { LandingGuideRef } from '@/lib/landing/page'
import type { MapWaterKind, PageWater } from '@/lib/map/water'
import { CREAM, LINE, MUTED, NAVY, Tag } from '@/components/site/ui'
import { waterCardId } from './water-card-id'

const KIND_LABEL: Record<MapWaterKind, string> = { lake: 'Lake', river: 'River', stream: 'Stream' }


export function WaterCards({ waters, guides, columns }: {
  waters: readonly PageWater[]
  guides: Record<string, LandingGuideRef>
  /** 2 in the narrow column next to the sidebar, 3 across the full width. */
  columns: 2 | 3
}) {
  return (
    <ul
      className={`m-0 grid list-none gap-4 p-0 grid-cols-1 sm:grid-cols-2 ${columns === 3 ? 'lg:grid-cols-3' : ''}`}
      aria-label="Waters on the map"
    >
      {waters.map(w => {
        const fishedBy = w.guideIds.flatMap(id => (guides[id] == null ? [] : [guides[id]]))
        const [first, ...rest] = w.photos
        return (
          <li
            key={w.id}
            id={waterCardId(w.id)}
            tabIndex={-1}
            className="flex flex-col overflow-hidden outline-none"
            style={{ background: CREAM, border: `1px solid ${LINE}`, borderRadius: 16, scrollMarginTop: 96 }}
          >
            {first != null && (
              <div className="relative" style={{ aspectRatio: '16 / 9', background: LINE }}>
                <Image src={first.url} alt={first.alt} fill sizes="(min-width: 1024px) 360px, 100vw" className="object-cover" style={{ objectPosition: first.focus }} />
              </div>
            )}
            <div className="flex flex-col gap-3" style={{ padding: '18px 18px 20px' }}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="f-display m-0" style={{ color: NAVY, fontWeight: 700, fontSize: 21, lineHeight: 1.2 }}>{w.name}</h3>
                <Tag tone="sand">{KIND_LABEL[w.kind]}</Tag>
              </div>
              {w.description != null && (
                <p className="f-body m-0 text-[15px]" style={{ color: MUTED, lineHeight: 1.55 }}>{w.description}</p>
              )}
              {rest.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {rest.slice(0, 3).map(p => (
                    <div key={p.path} className="relative overflow-hidden" style={{ aspectRatio: '1 / 1', borderRadius: 8, background: LINE }}>
                      <Image src={p.url} alt={p.alt} fill sizes="120px" className="object-cover" style={{ objectPosition: p.focus }} />
                    </div>
                  ))}
                </div>
              )}
              {fishedBy.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 f-body text-[14px]" style={{ color: NAVY }}>
                  <span style={{ color: MUTED }}>Guides here:</span>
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
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
