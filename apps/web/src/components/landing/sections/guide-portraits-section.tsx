/**
 * `guide_portraits` (FA-7.04) — "Your guides": portraits on grain (STYLE §5), the guides picked in
 * the panel by id. First name, photo and base come from each guide's own profile through the data
 * layer, which hands out first names only (PAGES.md rule 3); a guide that is not active or is hidden
 * does not resolve and is not drawn. The orange waters line names the page's waters (FA-7.05) whose
 * guides include this one, in the page's order; a guide on none has no line.
 *
 * An empty heading follows the count (design pass 8): "Your guide" with one guide, "Your guides" with
 * more. One guide = one portrait, no empty tiles; 2–4 sit side by side as on /iceland/day-trips.
 *
 * No profile link: a guide's profile address carries the surname. The water map and its cards
 * (FA-7.05) and the note go under the section (`below`), on the page background; a page with no
 * waters has no map.
 *
 * No grain of its own (design pass 2, tj 2026-12-09): the section draws only its content; the grain
 * is the section's background (panel: Background = grain). It drew its own grain box before, so a
 * section with a grain background showed grain inside grain (/iceland/trips, prod multi-day).
 */
import { GuidePortraitGrid, type GuidePortraitData } from '@/components/site/cards'
import { INK } from '@/components/site/ui'
import type { GuidePortraitsData } from '@fa/db/shared/landing/section-types'
import { WaterSection } from '@/components/landing/water-map/water-section'
import { SectionHead, has, type SectionContext } from './shared'

export function renderGuidePortraits(data: GuidePortraitsData, ctx: SectionContext) {
  // tj 2026-12-15: an empty list is valid and draws nothing, with no error log. On a `page` page it
  // was skipped before (the schema asked for a guide), so visitors there see no change; on an
  // `experience` page an empty list was filled with the offer's guides before this (`pageWithOffer`).
  if (data.items.length === 0) return null
  const guides: GuidePortraitData[] = data.items.flatMap(item => {
    const g = ctx.refs.guides[item.guide_id.toLowerCase()]
    if (g == null) return []
    const waters = ctx.refs.waters.filter(w => w.guideIds.includes(g.id)).map(w => w.name).join(', ')
    // `fullName` is the first name here: it is also the alt text, and the full name stays out of the page.
    return [{ fullName: g.firstName, photo: g.photo, base: g.base, waters: waters === '' ? null : waters, slug: null }]
  })
  if (guides.length === 0 && ctx.refs.waters.length === 0) return null

  return {
    node: (
      <div className="flex flex-col gap-7">
        <SectionHead eyebrow={data.eyebrow} heading={has(data.heading) ? data.heading : guides.length === 1 ? 'Your guide' : 'Your guides'} subtitle={data.subtitle} dark={ctx.dark} />
        {guides.length > 0 && <GuidePortraitGrid guides={guides} square={ctx.narrow} />}
      </div>
    ),
    below: ctx.refs.waters.length > 0 || has(data.body) ? (
      <>
        {ctx.refs.waters.length > 0 && (
          <div data-slot="water-map">
            <WaterSection waters={ctx.refs.waters} guides={ctx.refs.guides} pagePath={`/${ctx.pageSlug}`} preview={ctx.preview} previewLink={ctx.previewLink} />
          </div>
        )}
        {has(data.body) && <p className="f-body m-0 text-[15.5px]" style={{ lineHeight: 1.6, color: INK }}>{data.body}</p>}
      </>
    ) : undefined,
  }
}
