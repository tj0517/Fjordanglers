import type { ReactNode } from 'react'
import Link from 'next/link'
import type { Finances } from '@fa/core/money/read'
import type { MonthMoney } from '@fa/core/money/screens'
import { SECTION_TITLE } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { EmptyState } from '@/components/ui/states'
import { ROW, ROWS } from '@/components/ui/table'
import { amountText, dayText, euros, monthYear } from '@/lib/money-text'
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
  return (
    <>
      <PageHeader crumbs={[['Finances']]} label="Only for the owner" title="Finances" sub="Our fee, counted on the day it was paid, and what it cost us. In EUR." />
      <PageBody>
        {data.refundProblems.length > 0 && (
          <ul className={ROWS} aria-label="Refunds to check">
            {data.refundProblems.map(p => (
              <li key={`${p.kind}-${p.inquiryId}`} className={ROW} data-problem={p.kind}>
                <Link href={card(p.inquiryId)} className={NAME}>{p.name}</Link>
                <span className="text-danger">{PROBLEM[p.kind]}</span>
              </li>
            ))}
          </ul>
        )}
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
              {openOffers.noRate > 0 && <p className={NOTE}>{openOffers.noRate} without an amount in EUR, not in the sum.</p>}
            </Section>
            <Section title="Fixed fees"><FixedFees fees={data.fixedFees} today={today} /></Section>
            <Section title="One-off costs"><OneOffCosts costs={data.oneOff} today={today} /></Section>
          </div>
        </div>
      </PageBody>
    </>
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
        {data.noRate > 0 && <p className={NOTE}>{data.noRate} without a known exchange rate, not in the sums.</p>}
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
