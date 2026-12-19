/**
 * `where_when` (FA-7.04) — "Where it is, and when": info cards (pickup, what a day trip does not
 * cover, the season) and the month picker with species tiles (`SeasonPicker`, STYLE §5 "Kalendarz").
 * The info cards and the month the picker opens on are the section's own; the months, notes, ratings
 * and photos are the hub's season calendar (tj 2026-12-13, `ctx.refs.seasonCalendar`), shared by every
 * page of the hub. No calendar → no picker. A species without a photo is not drawn.
 *
 * Design pass (tj 2026-12-08): the info cards are 3D cards (.b3d) with their icon in the site's
 * orange (SALMON), and the tiles of the chosen month are ordered best → good → out of season.
 *
 * A `flow` type (tj 2026-12-13): it may sit in the column next to the sidebar (day-trips, right
 * after "About this trip"); there (`ctx.narrow`) the info cards and the species tiles stop at two
 * per row. On a page without a sidebar (trips, multi-day) it draws at full width as before.
 */
import { IconTile } from '@/components/site/cards'
import { SeasonPicker, type SeasonSpecies } from '@/components/site/season-picker'
import { MUTED, NAVY, PAGE_BG } from '@/components/site/ui'
import type { WhereWhenData } from '@fa/db/shared/landing/section-types'
import { SectionHead, has, photoUrl, type SectionContext } from './shared'

/** The icon's disc: the accent at 12% on cream. */

const ICONS = {
  pin: <><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  not_covered: <><circle cx="12" cy="12" r="9" /><path d="m6 6 12 12" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
} as const

export function renderWhereWhen(data: WhereWhenData, ctx: SectionContext) {
  const c = data.items[0]
  const info = c?.info ?? []
  const calendar = ctx.refs.seasonCalendar ?? null
  const species: SeasonSpecies[] = (calendar?.species ?? []).flatMap(sp => {
    const photo = photoUrl(ctx, sp.photo)
    if (photo == null) return []
    const ratings: SeasonSpecies['ratings'] = {}
    for (const m of sp.good_months) ratings[m] = 'good'
    for (const m of sp.best_months) ratings[m] = 'best'
    const notes: NonNullable<SeasonSpecies['notes']> = {}
    for (const n of sp.notes) notes[n.month] = n.text
    return [{ name: sp.name, photo, ratings, notes }]
  })
  const months = (calendar?.months ?? []).map(m => ({
    month: m.month,
    note: has(m.note) ? m.note : undefined,
    link: has(m.link_label) && m.link_href != null ? { href: m.link_href, label: m.link_label } : undefined,
  }))
  const picker = months.length > 0 && species.length > 0
  // The page's own month, when the hub's calendar offers it; else the picker opens on the first.
  const initialMonth = months.some(m => m.month === c?.initial_month) ? c?.initial_month ?? undefined : undefined

  if (info.length === 0 && !picker) return null
  return {
    node: (
      <div className="flex flex-col gap-6">
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
        {info.length > 0 && (
          <ul className={`m-0 grid list-none grid-cols-1 gap-3 p-0 ${ctx.narrow || info.length === 2 || info.length === 4 ? 'sm:grid-cols-2' : 'md:grid-cols-3'}`} data-testid="where-when-info">
            {info.map(card => (
              <li key={card.title} className="b3d flex gap-3.5 rounded-2xl p-5" style={{ background: PAGE_BG, color: NAVY }}>
                <IconTile>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ICONS[card.icon]}</svg>
                </IconTile>
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="f-body text-[16px] font-bold">{card.title}</span>
                  {has(card.text) && <span className="f-body text-[14.5px]" style={{ lineHeight: 1.5, color: MUTED }}>{card.text}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {picker && <SeasonPicker months={months} species={species} initialMonth={initialMonth} narrow={ctx.narrow} />}
      </div>
    ),
  }
}
