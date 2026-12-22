import { warsawToday } from '@fa/core/inquiries/dates'
import { FUNNEL_STAGES, type BreakdownRow, type FunnelRow, type ValueTotals } from '@fa/core/numbers/funnel'
import type { Period } from '@fa/core/numbers/period'
import type { Numbers } from '@fa/core/numbers/read'
import { CARD } from '@/components/ui/controls'
import { PeriodPicker } from './period-picker'

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']

/** "1 XII"; the year only when it is not this year. */
function day(value: string, thisYear: string): string {
  const [y, m, d] = value.split('-')
  return `${Number(d)} ${ROMAN[Number(m) - 1]}${y === thisYear ? '' : ` ${y}`}`
}

function rangeText({ from, to, previous }: Period): { now: string; before: string | null } {
  const year = warsawToday().slice(0, 4)
  return {
    now:    from == null ? `until ${day(to, year)}` : `${day(from, year)} – ${day(to, year)}`,
    before: previous == null ? null : `${day(previous.from, year)} – ${day(previous.to, year)}`,
  }
}

/** Whole euros, "18 400 €". The sum is in cents; only the display rounds. */
const euros = (cents: number) => `${Math.round(cents / 100).toLocaleString('en-US').replace(/,/g, ' ')} €`
const change = (pct: number | null) => (pct == null ? '—' : `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}%`)
const percent = (pct: number | null) => (pct == null ? '—' : `${pct}%`)

const TH = 'px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-primary/40'
const TD = 'px-3 py-2 tabular-nums'

export function NumbersScreen({ numbers }: { numbers: Numbers }) {
  const { period, funnel, value, byLocation, byLength } = numbers
  const range = rangeText(period)
  return (
    <div className="px-4 py-6 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <h1 className="text-foreground text-3xl font-bold f-display">Numbers</h1>
        <PeriodPicker value={period.key} from={period.from} to={period.to} />
        <p className="text-sm f-body text-foreground/55">
          <span data-range="now">{range.now}</span>
          {range.before != null && <span data-range="before" className="text-foreground/40">{'   vs '}{range.before}</span>}
        </p>
      </div>

      <Funnel rows={funnel} />
      <Value value={value} />
      <Breakdown title="Per location" rows={byLocation} />
      <Breakdown title="Per trip length" rows={byLength} />
    </div>
  )
}

function Funnel({ rows }: { rows: FunnelRow[] }) {
  return (
    <section className={`mt-6 overflow-x-auto ${CARD}`}>
      <table className="w-full text-sm f-body text-foreground" data-table="funnel">
        <thead>
          <tr className="border-b border-primary/8">
            <th className={TH}>Funnel</th>
            <th className={`${TH} text-right`}>Count</th>
            <th className={`${TH} text-right`}>vs prev.</th>
            <th className={`${TH} text-right`}>Conversion from previous stage</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-primary/8">
          {rows.map(row => (
            <tr key={row.key} data-stage={row.key}>
              <td className="px-3 py-2 font-semibold">{row.label}</td>
              <td className={`${TD} text-right`}>{row.count}</td>
              <td className={`${TD} text-right text-foreground/55`}>{change(row.changePct)}</td>
              <td className={`${TD} text-right text-foreground/55`}>{percent(row.conversionPct)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function noRate(count: number) {
  return count > 0 ? <span className="ml-1 text-xs text-foreground/45">({count} without a frozen rate, not in the sum)</span> : null
}

function Value({ value }: { value: ValueTotals }) {
  return (
    <section className={`mt-4 flex flex-wrap items-baseline gap-x-8 gap-y-2 px-4 py-3 text-sm f-body text-foreground ${CARD}`} data-section="value">
      <span className="text-foreground/55">Value (EUR, rate frozen at the event)</span>
      <span>Offers: <b data-value="offers">{euros(value.offersEurCents)}</b>{noRate(value.offersNoRate)}</span>
      <span>Deposits: <b data-value="deposits">{euros(value.depositsEurCents)}</b>{noRate(value.depositsNoRate)}</span>
    </section>
  )
}

const SHORT = ['New', 'Coll.', 'Wait.', 'Offer', 'Await.', 'Paid']

function Breakdown({ title, rows }: { title: string; rows: BreakdownRow[] }) {
  return (
    <section className={`mt-4 overflow-x-auto ${CARD}`}>
      <table className="w-full text-sm f-body text-foreground" data-table={title}>
        <thead>
          <tr className="border-b border-primary/8">
            <th className={TH}>{title}</th>
            {FUNNEL_STAGES.map((s, i) => <th key={s.key} className={`${TH} text-right`} title={s.label}>{SHORT[i]}</th>)}
            <th className={`${TH} text-right`}>Offers €</th>
            <th className={`${TH} text-right`}>Deposits €</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-primary/8">
          {rows.map(row => (
            <tr key={row.key} data-row={row.key}>
              <td className="px-3 py-2 font-semibold">{row.label}</td>
              {row.counts.map((n, i) => <td key={FUNNEL_STAGES[i].key} className={`${TD} text-right`}>{n}</td>)}
              <td className={`${TD} text-right`}>{euros(row.offersEurCents)}</td>
              <td className={`${TD} text-right`}>{euros(row.depositsEurCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
