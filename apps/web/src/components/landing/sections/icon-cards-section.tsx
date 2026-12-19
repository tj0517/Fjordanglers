/**
 * `icon_cards` (FA-7.08) — "One guide, start to finish": the 3D card with a navy circle and an icon
 * (STYLE §5 "card with icon"). The icon is picked from a list in the panel; the SVGs are the
 * mockup's, kept here because they are part of the layout, not content.
 */
import type { ReactNode } from 'react'
import { CardGrid, IconCard } from '@/components/site/cards'
import type { IconCardsData } from '@fa/db/shared/landing/section-types'
import { SectionHead, has, type SectionContext } from './shared'

const svg = (children: ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)

const ICONS: Record<IconCardsData['items'][number]['icon'], ReactNode> = {
  person: svg(<><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></>),
  water: svg(<><path d="M2 6c3-4 6-4 9 0s6 4 9 0" /><path d="M2 12c3-4 6-4 9 0s6 4 9 0" /><path d="M2 18c3-4 6-4 9 0s6 4 9 0" /></>),
  calendar: svg(<><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></>),
}

export function renderIconCards(data: IconCardsData, ctx: SectionContext) {
  return {
    node: (
      <div className="flex flex-col gap-5">
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
        <CardGrid count={data.items.length} narrow={ctx.narrow}>
          {data.items.map((card, i) => (
            <div key={`${i}-${card.title}`} className="flex flex-col [&>*]:flex-1" data-icon={card.icon}>
              <IconCard icon={ICONS[card.icon]} title={card.title}>{has(card.text) ? card.text : undefined}</IconCard>
            </div>
          ))}
        </CardGrid>
      </div>
    ),
  }
}
