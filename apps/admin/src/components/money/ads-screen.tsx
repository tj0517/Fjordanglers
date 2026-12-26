import type { Ads } from '@fa/core/money/read'
import type { AdsRow, AdsTotals } from '@fa/core/money/screens'
import { Bars, CHART_GRID, ChartCard, changeOf, Delta, Nothing, Spark, wholeEuros, type BarRow, type Ink } from '@/components/numbers/charts'
import { PeriodPicker } from '@/components/numbers/period-picker'
import { SECTION_TITLE } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { RIGHT, ROW, ROWS, ROW_HEAD, TD, TH, Table } from '@/components/ui/table'
import { Tile } from '@/components/ui/tile'
import { dayText, euros, leftOut } from '@/lib/money-text'
import { CampaignCountry } from './campaign-country'

const NOT_ASSIGNED = 'Not assigned'
const cost = (cents: number | null) => (cents == null ? '—' : euros(cents))

const COLUMNS: [string, (row: AdsRow) => string][] = [
  ['Spend', row => euros(row.spend.cents)],
  ['Inquiries', row => String(row.inquiries)],
  ['Bookings', row => `${row.bookings} · ${row.bookingsFromAds} from ads`],
  ['Earned', row => euros(row.earnedCents)],
  ['Cost per booking', row => `${cost(row.costPerBooking)} · ${cost(row.costPerAdBooking)} from ads`],
]

const TILES: { label: string; ink: Ink; of: (totals: AdsTotals) => number | null; text: (value: number | null) => string; cost?: boolean; noRate?: (totals: AdsTotals) => number }[] = [
  { label: 'Spend', ink: 'guide', of: t => t.spend.cents, text: cost, cost: true, noRate: t => t.spend.noRate },
  { label: 'Inquiries', ink: 'new', of: t => t.inquiries, text: String },
  { label: 'Bookings', ink: 'paid', of: t => t.bookings, text: String },
  { label: 'Earned', ink: 'paid', of: t => t.earnedCents, text: cost, noRate: t => t.noRate },
  { label: 'Cost per booking', ink: 'guide', of: t => t.costPerBooking, text: cost, cost: true },
]

export function AdsScreen({ data, year }: { data: Ads; year: string }) {
  const { period, previous } = data
  return (
    <>
      <PageHeader
        crumbs={[['Ads']]} label="Only for the owner" title="Ads"
        sub={<>
          <span data-range="now">{period.from == null ? `until ${dayText(period.to, year)}` : `${dayText(period.from, year)} – ${dayText(period.to, year)}`}</span>
          {period.previous != null && <span data-range="before"> vs {dayText(period.previous.from, year)} – {dayText(period.previous.to, year)}</span>}
        </>}
        actions={<PeriodPicker path="/ads" value={period.key} from={period.from} to={period.to} tab={null} />}
      />
      <PageBody>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5" data-section="totals">
          {TILES.map(({ label, ink, of, text, cost: isCost, noRate }) => {
            const left = noRate?.(data.totals) ?? 0
            return (
              <Tile key={label} label={label} value={text(of(data.totals))}>
                <span><Delta value={previous == null ? undefined : changeOf(of(data.totals), of(previous))} cost={isCost} /></span>
                {left > 0 && <span className="text-[12.5px] text-muted">{leftOut(left)}</span>}
                <span className="mt-auto"><Spark values={data.series.points.map(of)} ink={ink} /></span>
              </Tile>
            )
          })}
        </div>
        <CountryCharts rows={data.rows} />
        <AdsBlocks rows={data.rows} />
        <div className="hidden lg:block"><Table data-table="ads" className="min-w-[760px]">
          <thead>
            <tr>
              <th scope="col" className={TH}>Country</th>
              {COLUMNS.map(([label]) => <th key={label} scope="col" className={`${TH} ${RIGHT}`}>{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.rows.map(row => (
              <tr key={row.country} data-country={row.country ?? NOT_ASSIGNED}>
                <th scope="row" className={ROW_HEAD}>{row.country ?? NOT_ASSIGNED}</th>
                {COLUMNS.map(([label, of]) => <td key={label} className={`${TD} ${RIGHT} whitespace-nowrap`}>{of(row)}</td>)}
              </tr>
            ))}
          </tbody>
        </Table></div>
        <p className="text-[12.5px] text-muted">
          Inquiries count on the day they came in, bookings and earnings on the day of payment, unlike in Numbers.
          {data.noRate > 0 && ` ${leftOut(data.noRate)}`}
        </p>
        {data.campaigns.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className={SECTION_TITLE}>Campaigns</h2>
            <div className="lg:max-w-[760px]"><Table data-table="campaigns">
              <thead><tr><th scope="col" className={TH}>Campaign</th><th scope="col" className={TH}>Country</th></tr></thead>
              <tbody>
                {data.campaigns.map(c => (
                  <tr key={c.name}>
                    <th scope="row" className={`${ROW_HEAD} break-all`}>{c.name}</th>
                    <td className={TD}><CampaignCountry campaign={c.name} country={c.country} /></td>
                  </tr>
                ))}
              </tbody>
            </Table></div>
          </section>
        )}
      </PageBody>
    </>
  )
}

const whole = (cents: number) => Math.round(cents / 100)

function CountryCharts({ rows }: { rows: AdsRow[] }) {
  const bars = (of: (row: AdsRow) => Pick<BarRow, 'parts' | 'right'>) => rows.map((row): BarRow => ({ key: row.country ?? NOT_ASSIGNED, label: row.country ?? NOT_ASSIGNED, ...of(row) }))
  return (
    <div className={CHART_GRID}>
      <ChartCard title="Spend and earned" sub="EUR per country" legend={[{ name: 'Spend', ink: 'guide' }, { name: 'Earned', ink: 'paid' }]}>
        {rows.every(row => row.spend.cents === 0 && row.earnedCents === 0)
          ? <Nothing>No ads and no earnings in this period.</Nothing>
          : (
            <Bars beside format={wholeEuros} rows={bars(row => ({
              parts: [{ name: 'Spend', ink: 'guide', value: whole(row.spend.cents) }, { name: 'Earned', ink: 'paid', value: whole(row.earnedCents) }],
              right: <span className="flex flex-col text-right text-[12.5px] leading-[14px]"><span>{euros(row.spend.cents)}</span><b>{euros(row.earnedCents)}</b></span>,
            }))} />
          )}
      </ChartCard>
      <ChartCard title="Inquiries" sub="Per country, on the day they came in">
        {rows.every(row => row.inquiries === 0)
          ? <Nothing>No inquiries in this period.</Nothing>
          : <Bars rows={bars(row => ({ parts: [{ name: 'Inquiries', ink: 'new', value: row.inquiries }], right: <b>{row.inquiries}</b> }))} />}
      </ChartCard>
      <ChartCard title="Cost per booking" sub="EUR per country: the spend divided by all its bookings">
        {rows.every(row => row.costPerBooking == null)
          ? <Nothing>No bookings in this period.</Nothing>
          : <Bars format={wholeEuros} rows={bars(row => ({ parts: [{ name: 'Cost per booking', ink: 'guide', value: whole(row.costPerBooking ?? 0) }], right: <b>{cost(row.costPerBooking)}</b> }))} />}
      </ChartCard>
    </div>
  )
}

/** The same rows on a phone: a block per country with every number in it, nothing beyond the edge (tj 2026-12-25). */
function AdsBlocks({ rows }: { rows: AdsRow[] }) {
  return (
    <ul className={`${ROWS} lg:hidden`} data-list="ads">
      {rows.map(row => (
        <li key={row.country} className={ROW} data-country={row.country ?? NOT_ASSIGNED}>
          <h2 className="font-semibold">{row.country ?? NOT_ASSIGNED}</h2>
          <dl className="flex flex-col gap-1">
            {COLUMNS.map(([label, of]) => (
              <div key={label} className="flex items-baseline justify-between gap-3">
                <dt className="text-muted">{label}</dt><dd className="text-right">{of(row)}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  )
}
