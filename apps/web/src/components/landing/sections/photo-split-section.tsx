/**
 * `photo_split` (FA-7.08) — "Where you stay": the split section of STYLE §5. Left: the label pill,
 * the H2, numbered points (navy circles, the last one salmon) and a line of text; right: one photo
 * with floating cards — the "In an offer" card and the "Price shown in your offer" note.
 *
 * Lodging is part of a guide's plan (PAGES.md rule 1): the section explains the kinds of stay and
 * names no property; the panel's hint on the card title says so. Every empty field is not drawn;
 * a card with nothing in it is not drawn either. On a phone the cards sit under the photo.
 */
import Image from 'next/image'
import { CREAM, INK, MUTED, NAVY, PAGE_BG, SALMON } from '@/components/site/ui'
import type { PhotoSplitData } from '@fa/db/shared/landing/section-types'
import { SectionHead, has, moneyText, photoUrl, type SectionContext } from './shared'

type Row = { label: string; value: string }

function rowsOf(item: PhotoSplitData['items'][number]): Row[] {
  return item.card_rows.flatMap(r => {
    if (r.amount_cents != null) return [{ label: r.label, value: `${r.approx ? '~' : ''}${moneyText(r.amount_cents, r.currency)}` }]
    if (has(r.value)) return [{ label: r.label, value: r.value }]
    return []
  })
}

const floating = 'b3d rounded-[20px]'

export function renderPhotoSplit(data: PhotoSplitData, ctx: SectionContext) {
  const item = data.items[0]
  const points = item?.points ?? []
  const photo = item != null ? photoUrl(ctx, item.photo) : null
  const rows = item != null ? rowsOf(item) : []
  const hasCard = item != null && (has(item.card_title) || has(item.card_meta) || has(item.card_badge) || rows.length > 0)
  const hasNote = item != null && (has(item.note_title) || has(item.note_text))
  if (points.length === 0 && photo == null && !has(data.heading) && !has(data.body)) return null

  return {
    node: (
      <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-14" data-testid="photo-split">
        <div className="flex flex-col gap-6">
          {has(data.eyebrow) && (
            <span className="f-body self-start rounded-full px-3.5 py-1.5 text-[12.5px] font-bold uppercase tracking-[0.12em]" style={{ background: CREAM, color: NAVY, border: `1px solid ${NAVY}22` }}>
              {data.eyebrow}
            </span>
          )}
          <SectionHead heading={data.heading} dark={ctx.dark} />
          {points.length > 0 && (
            <ol className="m-0 flex list-none flex-col gap-5 p-0">
              {points.map((p, i) => (
                <li key={`${i}-${p.title}`} className="flex items-start gap-4">
                  <span
                    aria-hidden="true"
                    className="f-display flex h-9 w-9 flex-none items-center justify-center rounded-full text-[16px] font-bold"
                    style={{ background: i === points.length - 1 ? SALMON : NAVY, color: '#FFFFFF' }}
                  >
                    {i + 1}
                  </span>
                  <span className="flex flex-col gap-1">
                    <span className="f-display text-[19px] font-bold leading-tight" style={{ color: NAVY }}>{p.title}</span>
                    {has(p.text) && <span className="f-body text-[15.5px]" style={{ lineHeight: 1.55, color: MUTED }}>{p.text}</span>}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {has(data.body) && <p className="f-body m-0 text-[15.5px]" style={{ lineHeight: 1.6, color: INK }}>{data.body}</p>}
        </div>

        {(photo != null || hasCard || hasNote) && item != null && (
          // The mockup's layout (multi-day "Where you stay", design pass 9) with the cards swapped (pass
          // 10, tj): on a wide screen both cards sit inside the photo (600 px, radius 32) — the small
          // note top left, 24 px in; the offer card bottom left, at most 380 px wide — with a dark fade
          // at the top. On a phone the photo comes first, then the note, then the offer card.
          <div className="relative flex flex-col gap-4 lg:block lg:h-[600px] lg:overflow-hidden lg:rounded-[32px]" data-testid="photo-split-media">
            {photo != null && item.photo != null && (
              <div className="relative aspect-[6/5] overflow-hidden rounded-[32px] lg:absolute lg:inset-0 lg:aspect-auto lg:rounded-none">
                <Image src={photo} alt={item.photo.alt} fill sizes="(min-width: 1024px) 620px, 100vw" className="object-cover" style={{ objectPosition: item.photo.focus }} />
                <span aria-hidden="true" className="absolute inset-0 hidden lg:block" style={{ background: 'linear-gradient(to bottom, rgba(6,20,34,.4) 0%, rgba(6,20,34,0) 45%)' }} />
              </div>
            )}
            {hasNote && (
              <div className={`${floating} flex items-center gap-3 px-5 py-4 lg:absolute lg:left-6 lg:top-6 lg:z-10 lg:max-w-[340px]`} style={{ background: PAGE_BG, color: NAVY }}>
                <span aria-hidden="true" className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-[15px] font-bold" style={{ background: NAVY, color: '#FFFFFF' }}>✓</span>
                <span className="flex flex-col">
                  {has(item.note_title) && <span className="f-body text-[15px] font-bold">{item.note_title}</span>}
                  {has(item.note_text) && <span className="f-body text-[13.5px]" style={{ color: MUTED }}>{item.note_text}</span>}
                </span>
              </div>
            )}
            {hasCard && (
              <div className={`${floating} flex flex-col gap-3 p-5 lg:absolute lg:bottom-6 lg:left-6 lg:right-6 lg:z-10 lg:max-w-[380px]`} style={{ background: PAGE_BG, color: NAVY }} data-testid="photo-split-card">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex flex-col gap-0.5">
                    {has(item.card_title) && <span className="f-display text-[18px] font-bold leading-tight">{item.card_title}</span>}
                    {has(item.card_meta) && <span className="f-body text-[13.5px]" style={{ color: MUTED }}>{item.card_meta}</span>}
                  </span>
                  {has(item.card_badge) && (
                    <span className="f-body flex-none rounded-full px-2.5 py-1 text-[11.5px] font-bold uppercase tracking-[0.06em]" style={{ background: SALMON, color: '#FFFFFF' }}>
                      {item.card_badge}
                    </span>
                  )}
                </div>
                {rows.length > 0 && (
                  <dl className="m-0 flex flex-col">
                    {rows.map((r, i) => (
                      <div key={`${i}-${r.label}`} className="f-body flex items-baseline justify-between gap-4 py-2 text-[14.5px]" style={{ borderTop: i === 0 ? undefined : '1px solid #E3DBCE' }}>
                        <dt style={{ color: MUTED }}>{r.label}</dt>
                        <dd className="m-0 font-bold">{r.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    ),
  }
}
