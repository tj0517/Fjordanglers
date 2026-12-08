/**
 * `river_cards` (FA-7.06) — "Rivers and where they are": a light card per river (photo, name, the
 * rods and best-weeks chips, a line), every word from the panel. Three across even next to the
 * sidebar (the mockup's row of three); one column on a phone. An empty field is not drawn: no photo
 * → no photo box, no rods → no chip. No map here until the water map (FA-7.05) is on main.
 */
import Image from 'next/image'
import { CREAM, LINE, MUTED, NAVY, Tag } from '@/components/site/ui'
import type { RiverCardsData } from '@/lib/landing/section-types'
import { SectionHead, has, photoUrl, type SectionContext } from './shared'

export function renderRiverCards(data: RiverCardsData, ctx: SectionContext) {
  return {
    node: (
      <div className="flex flex-col gap-5">
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
        <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3" data-testid="river-cards">
          {data.items.map((river, i) => {
            const src = photoUrl(ctx, river.photo)
            return (
              <li
                key={`${i}-${river.name}`}
                className="flex flex-col overflow-hidden"
                style={{ background: CREAM, border: `1px solid ${LINE}`, borderRadius: 16, color: NAVY }}
              >
                {src != null && (
                  <div className="relative aspect-[4/3] w-full">
                    <Image
                      src={src}
                      alt={river.photo?.alt ?? river.name}
                      fill
                      sizes="(min-width: 1024px) 260px, (min-width: 640px) 50vw, 100vw"
                      className="object-cover"
                      style={{ objectPosition: river.photo?.focus }}
                    />
                  </div>
                )}
                <div className="flex flex-col gap-2 px-[18px] pb-[18px] pt-4">
                  <h3 className="f-display m-0 text-[20px] font-bold leading-tight">{river.name}</h3>
                  {(has(river.rods) || has(river.best_weeks)) && (
                    <div className="flex flex-wrap gap-1.5">
                      {has(river.rods) && <Tag tone="sand">{river.rods}</Tag>}
                      {has(river.best_weeks) && <Tag tone="sand">Best: {river.best_weeks}</Tag>}
                    </div>
                  )}
                  {has(river.text) && <p className="f-body m-0 text-[14.5px]" style={{ lineHeight: 1.5, color: MUTED }}>{river.text}</p>}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    ),
  }
}
