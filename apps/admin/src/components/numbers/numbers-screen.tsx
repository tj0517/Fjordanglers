import { warsawToday } from '@fa/core/inquiries/dates'
import { FUNNEL_STAGES, type BreakdownRow, type FunnelRow, type SeriesPoint } from '@fa/core/numbers/funnel'
import type { Period } from '@fa/core/numbers/period'
import type { Numbers } from '@fa/core/numbers/read'
import { PageBody, PageHeader } from '@/components/ui/page'
import { PhaseBadge } from '@/components/ui/phase-badge'
import { EmptyState } from '@/components/ui/states'
import { RIGHT, ROW_HEAD, TD, TH, Table } from '@/components/ui/table'
import { Tabs, type TabItem } from '@/components/ui/tabs'
import { Tile } from '@/components/ui/tile'
import { Bars, ChangeBars, ChartCard, Columns, Delta, Heat, Lines, Spark, type BarRow, type Ink, type LegendItem, type Part } from './charts'
import { PeriodPicker } from './period-picker'

export const NUMBERS_TABS = ['overview', 'funnel', 'location', 'length'] as const
export type NumbersTab = (typeof NUMBERS_TABS)[number]

const TABS: TabItem<NumbersTab>[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'funnel', label: 'Funnel' },
  { key: 'location', label: 'Per location' },
  { key: 'length', label: 'Per trip length' },
]

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']

/** "1 XII"; the year only when it is not this year. */
function day(value: string, thisYear: string): string {
  const [y, m, d] = value.split('-')
  return `${Number(d)} ${ROMAN[Number(m) - 1]}${y === thisYear ? '' : ` ${y}`}`
}

function rangeText({ from, to, previous }: Period, year: string): { now: string; before: string | null } {
  return {
    now:    from == null ? `until ${day(to, year)}` : `${day(from, year)} – ${day(to, year)}`,
    before: previous == null ? null : `${day(previous.from, year)} – ${day(previous.to, year)}`,
  }
}

/** What a bucket is called under a chart: its first day, or its month. */
function bucketText(point: SeriesPoint, bucket: Numbers['series']['bucket'], year: string): string {
  if (bucket !== 'month') return day(point.from, year)
  const [y, m] = point.from.split('-')
  return `${ROMAN[Number(m) - 1]}${y === year ? '' : ` ${y}`}`
}

const spaced = (value: number) => Math.round(value).toLocaleString('en-US').replace(/,/g, ' ')
/** Whole euros, "18 400 €". The sum is in cents; only the display rounds. */
const euros = (cents: number) => `${spaced(cents / 100)} €`
const wholeEuros = (value: number) => `${spaced(value)} €`
const percent = (pct: number | null) => (pct == null ? '—' : `${pct}%`)
const share = (part: number, whole: number) => (whole === 0 ? null : Math.round((part / whole) * 100))
/** Rounded % against the previous period: undefined when there is no previous period, null when it was 0 there. */
function changeOf(now: number, before: number | null | undefined) {
  if (before == null) return undefined
  return before === 0 ? null : Math.round(((now - before) / before) * 100)
}
/** The difference of two percentages, in points; `compared` says whether there is a previous period at all. */
function pointsOf(now: number | null, before: number | null, compared: boolean) {
  if (!compared) return undefined
  return now == null || before == null ? null : now - before
}
/** A stage's change as the funnel gives it, or undefined when there is no previous period. */
const stageChange = (row: FunnelRow) => (row.previous == null ? undefined : row.changePct)

// The stages of the funnel in the colours of the phases (the keys of FUNNEL_STAGES, in order).
const STAGE_INK: Ink[] = ['new', 'collecting', 'guide', 'offer', 'payment', 'paid']
const OFFER = 3
const PAID = 5

const HOW_FAR: LegendItem[] = [{ name: 'No offer yet', ink: 'none' }, { name: 'Offer presented', ink: 'offer' }, { name: 'Paid', ink: 'paid' }]
/** Of the inquiries behind `counts`: how many got no offer, an offer, a paid deposit. The three add up to all of them. */
const howFar = (counts: number[]): Part[] => [
  { name: 'No offer yet', ink: 'none', value: counts[0] - counts[OFFER] },
  { name: 'Offer presented', ink: 'offer', value: counts[OFFER] - counts[PAID] },
  { name: 'Paid', ink: 'paid', value: counts[PAID] },
]

interface Props { numbers: Numbers; tab: NumbersTab; keep: Record<string, string | undefined> }

export function NumbersScreen({ numbers, tab, keep }: Props) {
  const { period } = numbers
  const year = warsawToday().slice(0, 4)
  const range = rangeText(period, year)
  return (
    <>
      <PageHeader
        crumbs={[['Numbers']]} label="Only for the owner" title="Numbers"
        sub={<><span data-range="now">{range.now}</span>{range.before != null && <span data-range="before">{' vs '}{range.before}</span>}</>}
        actions={<PeriodPicker value={period.key} from={period.from} to={period.to} tab={tab === NUMBERS_TABS[0] ? null : tab} />}
        tabs={<Tabs items={TABS} active={tab} path="/numbers" keep={keep} />}
      />
      <PageBody>
        {tab === 'overview' && <Overview numbers={numbers} year={year} />}
        {tab === 'funnel' && <FunnelTab rows={numbers.funnel} />}
        {tab === 'location' && <Breakdown title="Per location" rows={numbers.byLocation} />}
        {tab === 'length' && <Breakdown title="Per trip length" rows={numbers.byLength} />}
        <p className="text-[12.5px] text-muted">Offers and deposits in EUR, at the rate frozen at the event. Each period counts the inquiries that came in during it.</p>
      </PageBody>
    </>
  )
}

/** What a chart says when all its numbers are zero. */
function Nothing({ children }: { children: string }) {
  return <p className="rounded-control bg-wash px-3 py-6 text-center text-[13px] text-muted">{children}</p>
}

function noRate(count: number) {
  return count > 0 ? <span className="text-[12.5px] text-muted">{count} without a frozen rate, not in the sum</span> : null
}

const GRID = 'grid grid-cols-1 items-start gap-4 xl:grid-cols-2 xl:gap-5'

function Overview({ numbers, year }: { numbers: Numbers; year: string }) {
  const { funnel, value, previousValue, series, byLocation, byLength } = numbers
  const labels = series.points.map(point => bucketText(point, series.bucket, year))
  const of = (pick: (point: SeriesPoint) => number) => series.points.map(pick)
  const compared = funnel[0].previous != null
  const paidNow = share(funnel[PAID].count, funnel[0].count)
  const paidBefore = funnel[0].previous == null || funnel[PAID].previous == null ? null : share(funnel[PAID].previous, funnel[0].previous)

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6" data-section="value">
        <Tile label="New inquiries" value={funnel[0].count}>
          <span><Delta value={stageChange(funnel[0])} /></span><Spark values={of(p => p.counts[0])} ink="new" />
        </Tile>
        <Tile label="Offers presented" value={funnel[OFFER].count}>
          <span><Delta value={stageChange(funnel[OFFER])} /></span><Spark values={of(p => p.counts[OFFER])} ink="offer" />
        </Tile>
        <Tile label="Paid" value={funnel[PAID].count}>
          <span><Delta value={stageChange(funnel[PAID])} /></span><Spark values={of(p => p.counts[PAID])} ink="paid" />
        </Tile>
        <Tile label="From new to paid" value={percent(paidNow)}>
          <span><Delta value={pointsOf(paidNow, paidBefore, compared)} unit=" pts" /></span><Spark values={of(p => share(p.counts[PAID], p.counts[0]) ?? 0)} ink="paid" />
        </Tile>
        <Tile label="Offers" value={<span data-value="offers">{euros(value.offersEurCents)}</span>}>
          <span><Delta value={changeOf(value.offersEurCents, previousValue?.offersEurCents)} /></span>{noRate(value.offersNoRate)}<Spark values={of(p => p.offersEurCents)} ink="offer" />
        </Tile>
        <Tile label="Deposits" value={<span data-value="deposits">{euros(value.depositsEurCents)}</span>}>
          <span><Delta value={changeOf(value.depositsEurCents, previousValue?.depositsEurCents)} /></span>{noRate(value.depositsNoRate)}<Spark values={of(p => p.depositsEurCents)} ink="paid" />
        </Tile>
      </div>

      {funnel[0].count === 0 && !(funnel[0].previous != null && funnel[0].previous > 0)
        ? <EmptyState title="No inquiries in this period" text="Pick another period to see the charts." />
        : (
          <div className={GRID}>
            <ChartCard title="New inquiries" sub={`By the ${series.bucket} they came in`} legend={!compared ? undefined : [{ name: 'This period', ink: 'new' }, { name: 'Previous period', ink: 'previous' }]}>
              <Lines
                title="New inquiries" labels={labels}
                series={[
                  ...(!compared ? [] : [{ name: 'previous period', ink: 'previous' as const, values: of(p => p.previousNew ?? 0) }]),
                  { name: 'this period', ink: 'new' as const, values: of(p => p.counts[0]) },
                ]}
              />
            </ChartCard>
            <ChartCard title="How far they got" sub={`Inquiries by the ${series.bucket} they came in`} legend={HOW_FAR}>
              <Columns title="How far they got" labels={labels} stacks={series.points.map(p => howFar(p.counts))} />
            </ChartCard>
            <ChartCard title="Deposits" sub={`EUR, by the ${series.bucket} the inquiry came in`}>
              {value.depositsEurCents === 0
                ? <Nothing>No deposits with a frozen rate in this period.</Nothing>
                : <Columns title="Deposits" labels={labels} format={wholeEuros} stacks={series.points.map(p => [{ name: 'Deposits', ink: 'paid', value: Math.round(p.depositsEurCents / 100) }])} />}
            </ChartCard>
            <Conversion rows={funnel} />
            <ChartCard title="Where they want to fish" sub="Inquiries per location, and how far they got" legend={HOW_FAR}>
              <Bars rows={byLocation.map(countRow)} />
            </ChartCard>
            <ChartCard title="Trip length" sub="Inquiries per trip length, and how far they got" legend={HOW_FAR}>
              <Bars rows={byLength.map(countRow)} />
            </ChartCard>
          </div>
        )}
    </>
  )
}

/** One row of a breakdown as a bar: its inquiries split by how far they got, the number, the change. */
function countRow(row: BreakdownRow): BarRow {
  return {
    key: row.key, label: row.label, parts: howFar(row.counts),
    right: <><b>{row.counts[0]}</b><Delta value={changeOf(row.counts[0], row.previous?.count)} /></>,
  }
}

function Conversion({ rows }: { rows: FunnelRow[] }) {
  return (
    <ChartCard title="Conversion from previous stage" sub={rows[0].previous == null ? 'Share of the stage before that got here' : 'Share of the stage before that got here; the thin mark is the previous period'}>
      <Bars
        max={100} format={value => `${value}%`}
        rows={rows.slice(1).map((row, i) => ({
          key: row.key, label: row.label, previous: row.previousConversionPct,
          parts: [{ name: row.label, ink: STAGE_INK[i + 1], value: row.conversionPct ?? 0 }],
          right: <><b>{percent(row.conversionPct)}</b><Delta value={pointsOf(row.conversionPct, row.previousConversionPct, rows[0].previous != null)} unit=" pts" /></>,
        }))}
      />
    </ChartCard>
  )
}

function FunnelTab({ rows }: { rows: FunnelRow[] }) {
  const compared = rows[0].previous != null
  return (
    <>
      <div className={GRID}>
        <ChartCard title="Funnel" sub={compared ? 'How many reached each phase; the thin mark is the previous period' : 'How many reached each phase'}>
          <Bars
            rows={rows.map((row, i) => ({
              key: row.key, label: row.label, previous: row.previous,
              parts: [{ name: row.label, ink: STAGE_INK[i], value: row.count }],
              right: <><b>{row.count}</b><Delta value={stageChange(row)} /></>,
            }))}
          />
        </ChartCard>
        {compared && (
          <ChartCard title="Change by phase" sub="Against the previous period">
            <ChangeBars rows={rows.map(row => ({ key: row.key, label: row.label, change: row.changePct }))} />
          </ChartCard>
        )}
      </div>
      <Table data-table="funnel">
        <thead>
          <tr>
            <th scope="col" className={TH}>Funnel</th>
            <th scope="col" className={`${TH} ${RIGHT}`}>Count</th>
            {compared && <th scope="col" className={`${TH} ${RIGHT}`}>Previous</th>}
            {compared && <th scope="col" className={`${TH} ${RIGHT}`}>vs prev.</th>}
            <th scope="col" className={`${TH} ${RIGHT}`}>Conversion from previous stage</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.key} data-stage={row.key}>
              <td className={ROW_HEAD}><PhaseBadge phase={row.key} /></td>
              <td className={`${TD} ${RIGHT}`}>{row.count}</td>
              {compared && <td className={`${TD} ${RIGHT} text-muted`}>{row.previous}</td>}
              {compared && <td className={`${TD} ${RIGHT}`}><Delta value={row.changePct} /></td>}
              <td className={`${TD} ${RIGHT}`}>{percent(row.conversionPct)}{row.previousConversionPct != null && <span className="ml-2"><Delta value={pointsOf(row.conversionPct, row.previousConversionPct, true)} unit=" pts" /></span>}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  )
}

const SHORT = ['New', 'Coll.', 'Wait.', 'Offer', 'Await.', 'Paid']

function moneyRow(row: BreakdownRow, cents: number, before: number | undefined, name: string, ink: Ink): BarRow {
  return {
    key: row.key, label: row.label, previous: before == null ? null : Math.round(before / 100),
    parts: [{ name, ink, value: Math.round(cents / 100) }],
    right: <><b>{euros(cents)}</b><Delta value={changeOf(cents, before)} /></>,
  }
}

function Breakdown({ title, rows }: { title: string; rows: BreakdownRow[] }) {
  if (rows.length === 0) return <EmptyState title="No inquiries in this period" text="Pick another period to see the numbers." />
  const compared = rows[0].previous != null
  const mark = compared ? '; the thin mark is the previous period' : ''
  return (
    <>
      <div className={GRID}>
        <ChartCard title="Inquiries" sub="And how far they got" legend={HOW_FAR}>
          <Bars rows={rows.map(countRow)} />
        </ChartCard>
        <ChartCard title="Share that reached each phase" sub="Of all new inquiries in the row; darker means more">
          <Heat
            columns={SHORT.slice(1)}
            rows={rows.map(row => ({
              key: row.key, label: row.label,
              cells: row.counts.slice(1).map((count, i) => ({ value: share(count, row.counts[0]), tip: `${row.label} · ${FUNNEL_STAGES[i + 1].label}: ${count} of ${row.counts[0]}` })),
            }))}
          />
        </ChartCard>
        <ChartCard title="Offers" sub={`EUR${mark}`}>
          {rows.every(row => row.offersEurCents === 0 && !row.previous?.offersEurCents)
            ? <Nothing>No offers with a frozen rate in this period.</Nothing>
            : <Bars format={wholeEuros} rows={rows.map(row => moneyRow(row, row.offersEurCents, row.previous?.offersEurCents, 'Offers', 'offer'))} />}
        </ChartCard>
        <ChartCard title="Deposits" sub={`EUR${mark}`}>
          {rows.every(row => row.depositsEurCents === 0 && !row.previous?.depositsEurCents)
            ? <Nothing>No deposits with a frozen rate in this period.</Nothing>
            : <Bars format={wholeEuros} rows={rows.map(row => moneyRow(row, row.depositsEurCents, row.previous?.depositsEurCents, 'Deposits', 'paid'))} />}
        </ChartCard>
      </div>
      <Table data-table={title} className="min-w-[680px]">
        <thead>
          <tr>
            <th scope="col" className={TH}>{title}</th>
            {FUNNEL_STAGES.map((s, i) => <th key={s.key} scope="col" className={`${TH} ${RIGHT}`} title={s.label}>{SHORT[i]}</th>)}
            <th scope="col" className={`${TH} ${RIGHT}`}>Offers €</th>
            <th scope="col" className={`${TH} ${RIGHT}`}>Deposits €</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.key} data-row={row.key}>
              <td className={ROW_HEAD}>{row.label}</td>
              {row.counts.map((n, i) => <td key={FUNNEL_STAGES[i].key} className={`${TD} ${RIGHT}`}>{n}</td>)}
              <td className={`${TD} ${RIGHT}`}>{euros(row.offersEurCents)}</td>
              <td className={`${TD} ${RIGHT}`}>{euros(row.depositsEurCents)}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  )
}
