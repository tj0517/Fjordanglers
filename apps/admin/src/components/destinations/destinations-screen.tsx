import { Fragment, type ReactNode } from 'react'
import { Link } from '@/components/ui/link'
import type { Destinations } from '@fa/core/destinations/read'
import { NEEDED, type CountryReadiness, type Gap, type GapLink } from '@fa/core/destinations/readiness'
import type { CountryComparison } from '@fa/core/money/read'
import type { CountryFigures } from '@fa/core/money/screens'
import { PeriodPicker } from '@/components/numbers/period-picker'
import { SECTION_TITLE } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { EmptyState } from '@/components/ui/states'
import { RIGHT, ROW, ROWS, ROW_HEAD, TD, TH, Table } from '@/components/ui/table'
import { euros, leftOut } from '@/lib/money-text'

const LINK = 'underline underline-offset-2 hover:no-underline'
const onOff = (on: boolean) => (on ? 'live' : 'none')

const CONDITIONS: [string, (row: CountryReadiness) => string][] = [
  ['Guides', row => `${row.guides} / ${NEEDED}`],
  ['Price lists', row => `${row.priceLists} / ${NEEDED}`],
  ['Country page', row => onOff(row.countryPage)],
  ['Trip page', row => onOff(row.tripPage)],
]

const FIGURES: [string, (row: CountryFigures) => string][] = [
  ['Inquiries', row => String(row.inquiries)],
  ['Bookings', row => String(row.bookings)],
  ['Earned', row => euros(row.earnedCents)],
  ['Ads', row => euros(row.spendCents)],
]

/** "Destinations" (FA-A.41): what a country lacks before ads, the countries side by side, and what is asked for elsewhere. */
export function DestinationsScreen({ destinations: { countries, asked }, comparison }: { destinations: Destinations; comparison: CountryComparison }) {
  const { period } = comparison
  return (
    <>
      <PageHeader crumbs={[['Destinations']]} label="FjordAnglers Admin" title="Destinations" />
      <PageBody>
        <section aria-label="Ready for ads" className="flex flex-col gap-2">
          <h2 className={SECTION_TITLE}>Ready for ads</h2>
          <CountryTable name="readiness" rows={countries} columns={CONDITIONS} last={row => <Verdict row={row} />} />
        </section>
        <section aria-label="Compare" className="flex flex-col gap-2">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <h2 className={SECTION_TITLE}>Compare</h2>
            <PeriodPicker path="/destinations" value={period.key} from={period.from} to={period.to} tab={null} />
          </div>
          <CountryTable name="compare" rows={comparison.rows} columns={FIGURES} right />
          {comparison.noRate > 0 && <p className="text-[12.5px] text-muted">{leftOut(comparison.noRate)}</p>}
        </section>
        <section aria-label="Asked for, not offered" className="flex flex-col gap-2">
          <h2 className={SECTION_TITLE}>Asked for, not offered</h2>
          {asked.length === 0
            ? <EmptyState title="No inquiries for other countries." />
            : (
              <ul className={`${ROWS} lg:max-w-[760px]`} data-list="asked">
                {asked.map(({ country, inquiries }) => (
                  <li key={country} data-country={country} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                    <span className="min-w-0 break-words font-semibold">{country}</span>
                    <span className="whitespace-nowrap">{inquiries} {inquiries === 1 ? 'inquiry' : 'inquiries'}</span>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </PageBody>
    </>
  )
}

interface CountryTableProps<Row> {
  name:    string
  rows:    Row[]
  columns: [string, (row: Row) => string][]
  right?:  boolean
  /** A last cell that says it in words. */
  last?:   (row: Row) => ReactNode
}

/** A row per country; on a phone a block per country, as in Ads. */
function CountryTable<Row extends { country: string }>({ name, rows, columns, right = false, last }: CountryTableProps<Row>) {
  const align = right ? RIGHT : ''
  return (
    <>
      <ul className={`${ROWS} lg:hidden`} data-list={name}>
        {rows.map(row => (
          <li key={row.country} className={ROW} data-country={row.country}>
            <h3 className="font-semibold">{row.country}</h3>
            <dl className="flex flex-col gap-1">
              {columns.map(([label, of]) => (
                <div key={label} className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted">{label}</dt><dd className="text-right">{of(row)}</dd>
                </div>
              ))}
            </dl>
            {last?.(row)}
          </li>
        ))}
      </ul>
      <div className="hidden lg:block"><Table data-table={name} className="min-w-[760px]">
        <thead>
          <tr>
            <th scope="col" className={TH}>Country</th>
            {columns.map(([label]) => <th key={label} scope="col" className={`${TH} ${align}`}>{label}</th>)}
            {last != null && <th scope="col" className={TH}><span className="sr-only">Ready or not</span></th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.country} data-country={row.country}>
              <th scope="row" className={ROW_HEAD}>{row.country}</th>
              {columns.map(([label, of]) => <td key={label} className={`${TD} ${align} whitespace-nowrap`}>{of(row)}</td>)}
              {last != null && <td className={`${TD} w-1/2`}>{last(row)}</td>}
            </tr>
          ))}
        </tbody>
      </Table></div>
    </>
  )
}

// ─── The verdict and what is missing ──────────────────────────────────────────

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`

function gapText(gap: Gap): string {
  switch (gap.kind) {
    case 'guides':       return plural(gap.missing, 'guide')
    case 'price_lists':  return plural(gap.missing, 'price list')
    case 'country_page': return 'country page'
    case 'trip_page':    return 'trip page'
  }
}

const PRICES = { label: 'No price list', href: (id: string) => `/guides/${id}?tab=prices` }

/** Where a gap leads when there is one place to go; null: the places are listed under the verdict. */
function placeOf(gap: Gap): string | null {
  if (gap.kind === 'guides') return '/guides'
  if (gap.kind === 'price_lists') return gap.guides.length === 0 ? '/guides' : null
  if (gap.pages.length > 1) return null
  return gap.pages.length === 1 ? `/pages/${gap.pages[0].id}` : '/pages'
}

function Places({ gap }: { gap: Gap }) {
  if (gap.kind === 'guides' || placeOf(gap) != null) return null
  const { label, href, links }: { label: string; href: (id: string) => string; links: GapLink[] } = gap.kind === 'price_lists'
    ? { ...PRICES, links: gap.guides }
    : { label: 'Switched off', href: id => `/pages/${id}`, links: gap.pages }
  return (
    <p className="text-[12.5px] text-muted" data-gap={gap.kind}>
      {label}: {links.map(({ id, name }, i) => (
        <Fragment key={id}>{i > 0 && ' · '}<Link href={href(id)} className={LINK}>{name}</Link></Fragment>
      ))}
    </p>
  )
}

function Verdict({ row }: { row: CountryReadiness }) {
  return (
    <div className="flex flex-col gap-1" data-verdict={row.ready ? 'ready' : 'not-ready'}>
      {row.ready
        ? <p className="font-semibold">Ready</p>
        : (
          <p>
            <span className="font-semibold">Not ready:</span>{' '}
            {row.blocking.map((gap, i) => {
              const place = placeOf(gap)
              return (
                <Fragment key={gap.kind}>
                  {i > 0 && ', '}
                  {place == null ? gapText(gap) : <Link href={place} className={LINK}>{gapText(gap)}</Link>}
                </Fragment>
              )
            })}
            {row.blocking.length === 1 && ' missing'}
          </p>
        )}
      {[...row.blocking, ...row.other].map(gap => <Places key={gap.kind} gap={gap} />)}
    </div>
  )
}
