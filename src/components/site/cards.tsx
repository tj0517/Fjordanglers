/**
 * The cards of the 3D style (docs/design/iceland-2026-12/STYLE.md §5): the step card, the icon card,
 * the grid that holds them, the guide portrait and the "split" section with a photo. All content
 * comes in through props; nothing here knows which page it is on.
 *
 * Where the 3D edge goes follows STYLE §3: a light card on cream takes `.b3d` (navy), a navy card
 * `.b3d-o` (orange); a portrait is a photo, so it takes none.
 */

import Image from 'next/image'
import type { ReactNode } from 'react'
import { GuideLink } from '@/components/guides/guide-link'
import { CREAM, LINE, MUTED, NAVY, ON_DARK, SALMON, Tag, guideFirstName, PAGE_BG } from './ui'

const cardTitleStyle = { margin: 0, fontWeight: 700, fontSize: 22, lineHeight: 1.2, letterSpacing: '-.01em' } as const

/**
 * Columns per item count that never leave one card alone on a row (STYLE §5: never 3+1 or 4+1).
 * 2 → 1 / 2; 3 → 1 / 3; 4 → 1 / 2×2 / 4 (from lg, 1024 px: a 1280 laptop with its scrollbar still gets
 * one row — design pass 2). `narrow` caps it at two columns (a column next to a sidebar).
 */
const GRID_CLASS = {
  2: 'grid grid-cols-1 gap-4 sm:grid-cols-2',
  3: 'grid grid-cols-1 gap-4 md:grid-cols-3',
  4: 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4',
} as const

/** `as="ol"`/`"ul"` keeps a list a list: the children are then `<li>`s. */
export function CardGrid({ count, narrow = false, as: Element = 'div', children }: {
  count: number
  narrow?: boolean
  as?: 'div' | 'ol' | 'ul'
  children: ReactNode
}) {
  const columns = narrow || count === 2 || count > 4 ? 2 : count === 3 ? 3 : count === 4 ? 4 : 2
  return <Element className={`${GRID_CLASS[columns]} m-0 list-none p-0`} data-testid="card-grid">{children}</Element>
}

/** A step: number 01–04 in orange, an optional time tag, title and text. `navy` = the highlighted step. */
export function StepCard({
  number, title, label, navy = false, children,
}: { number: number; title: string; label?: string; navy?: boolean; children?: ReactNode }) {
  return (
    <div
      className={`${navy ? 'b3d-o' : 'b3d'} flex flex-col gap-3`}
      style={{ background: navy ? NAVY : CREAM, color: navy ? '#FFFFFF' : NAVY, borderRadius: 16, padding: '22px 22px 24px' }}
    >
      <div className="flex items-start justify-between gap-3">
        <span aria-hidden="true" className="f-display" style={{ fontWeight: 700, fontSize: 40, lineHeight: 1, color: navy ? SALMON : SALMON }}>
          {String(number).padStart(2, '0')}
        </span>
        {label != null && label !== '' && (
          <Tag tone="sand">{label}</Tag>
        )}
      </div>
      <h3 className="f-display" style={cardTitleStyle}>{title}</h3>
      {children != null && (
        <div className="f-body text-[15.5px]" style={{ lineHeight: 1.55, color: navy ? ON_DARK : MUTED }}>{children}</div>
      )}
    </div>
  )
}

/**
 * The site's icon tile (design pass 9, tj 2026-12-08): the icon in the standard orange on a light
 * orange circle — the info cards of "Where it is, and when" and the "One guide, start to finish"
 * cards draw the same one.
 */
export function IconTile({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden="true" className="flex h-[42px] w-[42px] flex-none items-center justify-center rounded-full" style={{ background: 'rgba(230, 126, 80, 0.12)', color: SALMON }}>
      {children}
    </span>
  )
}

/** A card with the icon tile instead of a number ("One guide, start to finish"). */
export function IconCard({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="b3d flex flex-col gap-4" style={{ background: PAGE_BG, color: NAVY, borderRadius: 16, padding: '22px 22px 24px' }}>
      <IconTile>{icon}</IconTile>
      <h3 className="f-display" style={cardTitleStyle}>{title}</h3>
      {children != null && <div className="f-body text-[15.5px]" style={{ lineHeight: 1.55, color: MUTED }}>{children}</div>}
    </div>
  )
}

export type GuidePortraitData = {
  /** The full name: the alt text keeps it, the visible text shows the first name (STYLE §5, D4). */
  fullName: string
  photo:    string | null
  /** The light line: where the guide is based ("Reykjavík, Iceland"), or the page's own short line. */
  base?:    string | null
  /** Waters or species, the orange line. */
  waters?:  string | null
  /** The profile's slug; without one the portrait is a plain block (GuideLink, FA-1.86). */
  slug?:    string | null
}

/** A large portrait on a grain block: no frame, gradient from the bottom, first name, base, waters. */
export function GuidePortrait({ guide, square = false, sizes = '(min-width: 1024px) 300px, 100vw' }: {
  guide: GuidePortraitData
  /** `1/1` in a 2×2 grid inside a narrow column; `4/5` across the full width. */
  square?: boolean
  sizes?: string
}) {
  const body = (
    <>
      {guide.photo != null ? (
        <Image src={guide.photo} alt={guide.fullName} fill sizes={sizes} className="object-cover" style={{ objectPosition: 'center 25%' }} />
      ) : null}
      <span aria-hidden="true" className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(7,22,36,.88) 0%, rgba(7,22,36,0) 55%)' }} />
      <span className="absolute bottom-5 left-5 right-5 flex flex-col gap-1">
        <span className="f-display text-[24px] font-bold leading-tight" style={{ color: '#FFFFFF' }}>{guideFirstName(guide.fullName)}</span>
        {guide.base != null && guide.base !== '' && <span className="f-body text-[14.5px]" style={{ color: ON_DARK }}>{guide.base}</span>}
        {guide.waters != null && guide.waters !== '' && <span className="f-body text-[14px] font-semibold" style={{ color: SALMON }}>{guide.waters}</span>}
      </span>
    </>
  )
  return (
    <GuideLink
      slug={guide.slug}
      className="relative block overflow-hidden"
      style={{ aspectRatio: square ? '1 / 1' : '4 / 5', borderRadius: 18, background: NAVY, textDecoration: 'none' }}
    >
      {body}
    </GuideLink>
  )
}

/**
 * Columns for `n` portraits so the last row is never a single one: 4, else 3, else 2. A count one
 * above a multiple of 12 (13, 25…) leaves one alone with any of them; it gets 4 (docs/deferred-tasks.md).
 */
export function portraitColumns(n: number): 1 | 2 | 3 | 4 {
  if (n <= 1) return 1
  if (n <= 4) return n as 2 | 3 | 4
  for (const c of [4, 3, 2] as const) if (n % c !== 1) return c
  return 4
}

/**
 * Fewer than four keep the width a portrait has in a row of four, so one guide is not a wall-sized
 * photo. Centred (design pass 2, tj 2026-12-09): the row sits in the middle of its section or panel
 * for 1, 2, 3 or 4 guides, and a short last row (3 guides two a row in a narrow column, 5 = 3 + 2)
 * is centred too — a wrapping flex row, each portrait as wide as its column would be.
 */
const PORTRAIT_ROW = {
  1: { row: 'max-w-[300px]', item: 'w-full' },
  2: { row: 'max-w-[616px]', item: 'w-full sm:w-[calc((100%_-_16px)/2)]' },
  3: { row: 'max-w-[932px]', item: 'w-full md:w-[calc((100%_-_32px)/3)]' },
  4: { row: '',              item: 'w-full sm:w-[calc((100%_-_16px)/2)] lg:w-[calc((100%_-_48px)/4)]' },
} as const

export function GuidePortraitGrid({ guides, square = false }: { guides: readonly GuidePortraitData[]; square?: boolean }) {
  const columns = square ? Math.min(2, portraitColumns(guides.length)) as 1 | 2 : portraitColumns(guides.length)
  const { row, item } = PORTRAIT_ROW[columns]
  return (
    <div className={`mx-auto flex w-full flex-wrap justify-center gap-4 ${row}`} data-testid="guide-portraits" data-columns={columns}>
      {guides.map(g => (
        <div key={g.fullName + (g.slug ?? '')} className={item}>
          <GuidePortrait guide={g} square={square} />
        </div>
      ))}
    </div>
  )
}

type SplitFloatingCard = { title: string; text?: string }

/**
 * The explanatory section (STYLE §5 "split", after the home page's "How it works"): label pill, h2
 * and a numbered list on the left (navy circles, the last one orange), one photo on the right with
 * one or two floating cream cards.
 */
export function SplitSection({ label, title, items, photo, cards }: {
  label: string
  title: string
  items: readonly { title: string; text?: string }[]
  photo: { src: string; alt: string; position?: string }
  /** One or two; the first floats at the top, the second at the bottom. */
  cards: readonly SplitFloatingCard[]
}) {
  return (
    <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-14">
      <div className="flex flex-col items-start gap-6">
        <span className="f-body" style={{ fontSize: 14, fontWeight: 500, color: MUTED, background: CREAM, border: `1px solid ${LINE}`, borderRadius: 999, padding: '7px 16px' }}>
          {label}
        </span>
        <h2 className="f-display" style={{ margin: 0, fontWeight: 700, fontSize: 'clamp(30px, 4vw, 38px)', lineHeight: 1.12, letterSpacing: '-.01em', color: NAVY }}>{title}</h2>
        <ol className="m-0 flex w-full list-none flex-col p-0">
          {items.map((item, i) => {
            const last = i === items.length - 1
            return (
              <li key={item.title} className="flex gap-[18px] py-[16px]" style={{ borderBottom: last ? 'none' : `1px solid ${LINE}` }}>
                <span
                  aria-hidden="true"
                  className="f-body flex h-10 w-10 flex-none items-center justify-center rounded-full text-[15px] font-bold"
                  style={{ background: last ? SALMON : NAVY, color: last ? NAVY : '#FFFFFF' }}
                >
                  {i + 1}
                </span>
                <span className="flex flex-col gap-1">
                  <span className="f-body text-[18px] font-bold" style={{ color: NAVY }}>{item.title}</span>
                  {item.text != null && <span className="f-body text-[16px]" style={{ lineHeight: 1.5, color: MUTED }}>{item.text}</span>}
                </span>
              </li>
            )
          })}
        </ol>
      </div>
      <div className="relative overflow-hidden" style={{ height: 'clamp(420px, 55vw, 620px)', borderRadius: 32 }}>
        <Image src={photo.src} alt={photo.alt} fill sizes="(min-width: 1024px) 600px, 100vw" className="object-cover" style={{ objectPosition: photo.position ?? 'center' }} />
        {cards.slice(0, 2).map((card, i) => (
          <div
            key={card.title}
            className={`absolute left-5 right-5 flex max-w-[340px] flex-col gap-1 ${i === 0 ? 'top-5' : 'bottom-5'}`}
            style={{ background: CREAM, color: NAVY, borderRadius: 18, padding: '16px 18px', boxShadow: '0 18px 40px rgba(0,0,0,.22)' }}
          >
            <span className="f-body text-[15px] font-bold">{card.title}</span>
            {card.text != null && <span className="f-body text-[13.5px]" style={{ lineHeight: 1.45, color: MUTED }}>{card.text}</span>}
          </div>
        ))}
      </div>
    </div>
  )
}
