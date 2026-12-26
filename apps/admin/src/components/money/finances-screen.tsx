import type { ReactNode } from 'react'
import { Link } from '@/components/ui/link'
import type { Finances } from '@fa/core/money/read'
import type { MonthMoney, MonthPoint, YearMoney } from '@fa/core/money/screens'
import { Bars, CHART_GRID, ChartCard, changeOf, Columns, Delta, Nothing, Spark, wholeEuros } from '@/components/numbers/charts'
import { SECTION_TITLE } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { EmptyState } from '@/components/ui/states'
import { ROW, ROWS } from '@/components/ui/table'
import { Tile } from '@/components/ui/tile'
import { amountText, dayText, euros, leftOut, monthName, monthYear } from '@/lib/money-text'
import { FixedFees, OneOffCosts } from './costs'

const card = (inquiryId: string) => `/inquiries/${inquiryId}`
const NAME = 'min-w-0 break-words font-semibold hover:underline'
const LINE = 'flex items-baseline justify-between gap-3'
const NOTE = 'text-[12.5px] text-muted'

const PROBLEM = {
  refused: 'A refund made in Stripe does not fit the deposit, so it is not counted.',
  twin:    'Two identical refunds, one from Stripe and one marked by hand. Both count.',
}

export function FinancesScreen({ data }: { data: Finances }) {
  const { openOffers, today } = data
  const year = today.slice(0, 4)
  const { range, previous } = data.year
  return (
    <>
      <PageHeader crumbs={[['Finances']]} label="Only for the owner" title="Finances"
        sub={<>
          <p>Our fee, counted on the day it was paid, and what it cost us. In EUR.</p>
          <p data-range="year">{dayText(range.from, year)} – {dayText(range.to, year)} vs {dayText(previous.from, year)} – {dayText(previous.to, year)}</p>
        </>}
      />
      <PageBody>
        <YearTiles year={data.year} name={year} openOffers={openOffers} />
        <YearCharts year={data.year} name={year} />
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:gap-6">
          <Section title="Month by month">
            <div className={ROWS}>
              <div className={`${MONTH_GRID} bg-background px-4 py-2 text-xs font-medium text-muted`} aria-hidden>
                <span>Month</span><span className="text-right">Earned</span><span className="text-right">Costs</span><span className="text-right">Left</span>
              </div>
              {data.months.map(month => <Month key={month.month} data={month} year={year} />)}
            </div>
          </Section>
          <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
            <Section title="Open offers">
              <p className={NOTE}>Our fees from offers waiting for payment. Not in the earnings.</p>
              {openOffers.offers.length === 0
                ? <EmptyState title="No offers waiting for payment" />
                : (
                  <div className={ROWS} data-section="open-offers">
                    <div className={`${ROW} bg-background`}><div className={LINE}><b>Together</b><b data-value="open-offers">{euros(openOffers.totalCents)}</b></div></div>
                    {openOffers.offers.map(offer => (
                      <div key={offer.inquiryId} className={ROW}>
                        <div className={LINE}>
                          <Link href={card(offer.inquiryId)} className={NAME}>{offer.name}</Link>
                          <span className="whitespace-nowrap">{offer.eurCents == null ? '—' : euros(offer.eurCents)}</span>
                        </div>
                        <span className={NOTE}>since {dayText(offer.since, year)}{offer.amount != null && offer.amount.currency !== 'EUR' && ` · ${amountText(offer.amount)}`}</span>
                      </div>
                    ))}
                  </div>
                )}
              {openOffers.noRate > 0 && <p className={NOTE}>{leftOut(openOffers.noRate)}</p>}
            </Section>
            <Section title="Fixed fees"><FixedFees fees={data.fixedFees} today={today} /></Section>
            <Section title="One-off costs"><OneOffCosts costs={data.oneOff} today={today} /></Section>
            {data.refundProblems.length > 0 && (
              <Section title="Refunds to check">
                <ul className={ROWS} aria-label="Refunds to check">
                  {data.refundProblems.map(p => (
                    <li key={`${p.kind}-${p.inquiryId}`} className={ROW} data-problem={p.kind}>
                      <Link href={card(p.inquiryId)} className={NAME}>{p.name}</Link>
                      <span className="text-danger">{PROBLEM[p.kind]}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </div>
        </div>
      </PageBody>
    </>
  )
}

const noRate = (count: number) => (count > 0 ? <span className={NOTE}>{leftOut(count)}</span> : null)

/** This year up to today, against the same days of the year before; the open offers are of now. */
function YearTiles({ year: { earned, costs, leftCents, previous, months }, name, openOffers }: { year: YearMoney; name: string; openOffers: Finances['openOffers'] }) {
  const of = (pick: (month: MonthPoint) => number) => months.map(pick)
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-section="year">
      <Tile label={`Earned ${name}`} value={euros(earned.cents)}>
        <span><Delta value={changeOf(earned.cents, previous.earnedCents)} /></span>{noRate(earned.noRate)}<span className="mt-auto"><Spark values={of(m => m.earnedCents)} ink="paid" /></span>
      </Tile>
      <Tile label={`Costs ${name}`} value={euros(costs.cents)}>
        <span><Delta value={changeOf(costs.cents, previous.costsCents)} cost /></span>{noRate(costs.noRate)}<span className="mt-auto"><Spark values={of(m => m.costsCents)} ink="guide" /></span>
      </Tile>
      <Tile label={`Left ${name}`} value={<span className={leftCents < 0 ? 'text-danger' : ''}>{euros(leftCents)}</span>}>
        <span><Delta value={changeOf(leftCents, previous.leftCents)} /></span><span className="mt-auto"><Spark values={of(m => m.leftCents)} ink="new" /></span>
      </Tile>
      <Tile label="Open offers" value={euros(openOffers.totalCents)}><span className={NOTE}>waiting for payment, not in the earnings</span></Tile>
    </div>
  )
}

const KIND: Record<YearMoney['kinds'][number]['kind'], string> = { ads: 'Google Ads', stripe: 'Stripe fees', fixed: 'Fixed fees', one_off: 'One-off costs' }
const whole = (cents: number) => Math.round(cents / 100)

function YearCharts({ year: { costs, months, kinds }, name }: { year: YearMoney; name: string }) {
  const labels = months.map(m => monthName(m.month))
  const nothing = months.every(m => m.earnedCents === 0 && m.costsCents === 0)
  return (
    <div className={CHART_GRID}>
      <ChartCard title="Earned and costs" sub={`EUR by month, ${name}`} legend={[{ name: 'Earned', ink: 'paid' }, { name: 'Costs', ink: 'guide' }]}>
        {nothing
          ? <Nothing>No payments and no costs this year yet.</Nothing>
          : <Columns beside title="Earned and costs" labels={labels} format={wholeEuros} stacks={months.map(m => [{ name: 'Earned', ink: 'paid', value: whole(m.earnedCents) }, { name: 'Costs', ink: 'guide', value: whole(m.costsCents) }])} />}
      </ChartCard>
      <ChartCard title="Left" sub={`Earned less costs, EUR by month, ${name}`}>
        {nothing
          ? <Nothing>No payments and no costs this year yet.</Nothing>
          : <Columns title="Left" labels={labels} format={wholeEuros} stacks={months.map(m => [{ name: 'Left', ink: m.leftCents < 0 ? 'bad' : 'new', value: whole(m.leftCents) }])} />}
      </ChartCard>
      <ChartCard title="What the costs go on" sub={`EUR, ${name}`}>
        {costs.cents === 0
          ? <Nothing>No costs this year yet.</Nothing>
          : <Bars format={wholeEuros} rows={kinds.map(({ kind, cents }) => ({ key: kind, label: KIND[kind], parts: [{ name: KIND[kind], ink: 'guide', value: whole(cents) }], right: <b>{euros(cents)}</b> }))} />}
      </ChartCard>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="flex min-w-0 flex-col gap-2"><h2 className={SECTION_TITLE}>{title}</h2>{children}</section>
}

const MONTH_GRID = 'grid grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))] gap-2'

function Month({ data, year }: { data: MonthMoney; year: string }) {
  return (
    <details data-month={data.month} className="group">
      <summary className={`${MONTH_GRID} cursor-pointer px-4 py-3 hover:bg-wash`}>
        <span className="font-semibold">
          {monthYear(data.month)}
          {data.refunds > 0 && <span className="block text-[12.5px] font-normal text-muted">{data.refunds} {data.refunds === 1 ? 'refund' : 'refunds'}</span>}
        </span>
        <span className="text-right" data-value="earned">{euros(data.earnedCents)}</span>
        <span className="text-right" data-value="costs">{euros(data.costsCents)}</span>
        <span className={`text-right font-semibold ${data.leftCents < 0 ? 'text-danger' : ''}`} data-value="left">{euros(data.leftCents)}</span>
      </summary>
      <div className="flex flex-col gap-4 border-t border-line-soft bg-background px-4 py-3">
        <Lines title="Payments" empty="No payments">
          {data.payments.map(p => (
            <li key={p.inquiryId}>
              <div className={LINE}>
                <Link href={card(p.inquiryId)} className={NAME}>{p.name}</Link>
                <span className="whitespace-nowrap">{p.earnedCents == null ? '—' : euros(p.earnedCents)}</span>
              </div>
              <span className={NOTE}>
                {dayText(p.day, year)}{p.amount != null && ` · ${amountText(p.amount)}`}
                {p.refunds.map(r => ` · refund ${p.amount == null ? '' : `${amountText({ cents: r.cents, currency: p.amount.currency })}, `}${dayText(r.on, year)}`)}
                {!p.booking && ' · not a booking'}
              </span>
            </li>
          ))}
        </Lines>
        <Lines title="Costs" empty="No costs">
          {data.costs.map(c => (
            <li key={`${c.kind}-${c.name}`} className={LINE} data-cost={c.kind}>
              <span className="min-w-0 break-words">{c.name}</span><span className="whitespace-nowrap">{euros(c.cents)}</span>
            </li>
          ))}
        </Lines>
        {data.noRate > 0 && <p className={NOTE}>{leftOut(data.noRate)}</p>}
      </div>
    </details>
  )
}

function Lines({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-muted">{title}</h3>
      {children.length === 0 ? <p className={NOTE}>{empty}</p> : <ul className="flex flex-col gap-1.5">{children}</ul>}
    </div>
  )
}
