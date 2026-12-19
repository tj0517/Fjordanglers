/**
 * `offer_prices` (FA-7.13) — "Price" on an experience page: the offer's price table, days down the
 * side and anglers across, each cell the group's total (guide price + FA fee, `money()` in
 * lib/pricing/experience-price). The rows are the offer's current ones, put into the section by the
 * data layer at render (packages/db/src/landing-experience.ts) — the section stores only its texts.
 *
 * Nothing to draw (a `custom` offer, a `fixed` one nobody priced yet, or this type on a page that is not
 * an experience page): the public gets nothing — an empty table is not drawn — and the admin preview
 * a one-line note saying why.
 */
import { MUTED, NAVY } from '@/components/site/ui'
import type { OfferPricesRenderData } from '@fa/db/shared/landing/types/experience'
import { SectionHead, has, moneyText, type SectionContext } from './shared'

export function renderOfferPrices(data: OfferPricesRenderData, ctx: SectionContext) {
  const rows = data.items
  if (rows.length === 0) {
    if (!ctx.preview) return null
    return {
      node: (
        <div className="flex flex-col gap-4">
          <SectionHead eyebrow={data.eyebrow} heading={data.heading} dark={ctx.dark} />
          <p className="f-body m-0 text-[14px] font-semibold" data-testid="offer-prices-empty">
            Admin preview: the offer has no current price rows, so the public sees nothing here.
          </p>
        </div>
      ),
    }
  }

  const days = [...new Set(rows.map(r => r.days))].sort((a, b) => a - b)
  const anglers = [...new Set(rows.map(r => r.anglers))].sort((a, b) => a - b)
  const cell = new Map(rows.map(r => [`${r.days}:${r.anglers}`, r]))
  const text = ctx.dark ? 'text-white' : ''
  const line = ctx.dark ? 'rgba(255,255,255,.22)' : 'rgba(10,46,77,0.12)'

  return {
    node: (
      <div className="flex flex-col gap-5">
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} dark={ctx.dark} />
        <div className="overflow-x-auto">
          <table className={`f-body w-full border-collapse text-[15.5px] ${text}`} style={ctx.dark ? undefined : { color: NAVY }} data-testid="offer-prices">
            <thead>
              <tr>
                <th scope="col" className="py-3 pr-4 text-left text-[12.5px] font-bold uppercase tracking-[0.12em]" style={{ borderBottom: `1px solid ${line}` }}>
                  Days
                </th>
                {anglers.map(a => (
                  <th key={a} scope="col" className="px-3 py-3 text-right text-[12.5px] font-bold uppercase tracking-[0.12em]" style={{ borderBottom: `1px solid ${line}` }}>
                    {a === 1 ? '1 angler' : `${a} anglers`}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map(d => (
                <tr key={d}>
                  <th scope="row" className="py-3 pr-4 text-left font-semibold" style={{ borderBottom: `1px solid ${line}` }}>
                    {d === 1 ? '1 day' : `${d} days`}
                  </th>
                  {anglers.map(a => {
                    const r = cell.get(`${d}:${a}`)
                    return (
                      <td key={a} className="f-display px-3 py-3 text-right text-[18px] font-bold" style={{ borderBottom: `1px solid ${line}` }} data-testid={`offer-price-${d}-${a}`}>
                        {r == null ? <span style={{ color: ctx.dark ? undefined : MUTED }}>—</span> : moneyText(r.total_cents, r.currency)}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {has(data.body) && <p className="f-body m-0 text-[15px]" style={{ lineHeight: 1.55 }}>{data.body}</p>}
      </div>
    ),
  }
}
