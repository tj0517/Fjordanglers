import type { Ads } from '@fa/core/money/read'
import type { AdsRow } from '@fa/core/money/screens'
import { PeriodPicker } from '@/components/numbers/period-picker'
import { SECTION_TITLE } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { RIGHT, ROW, ROWS, ROW_HEAD, TD, TH, Table } from '@/components/ui/table'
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

export function AdsScreen({ data, year }: { data: Ads; year: string }) {
  const { period } = data
  return (
    <>
      <PageHeader
        crumbs={[['Ads']]} label="Only for the owner" title="Ads"
        sub={period.from == null ? `until ${dayText(period.to, year)}` : `${dayText(period.from, year)} – ${dayText(period.to, year)}`}
        actions={<PeriodPicker path="/ads" value={period.key} from={period.from} to={period.to} tab={null} />}
      />
      <PageBody>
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
