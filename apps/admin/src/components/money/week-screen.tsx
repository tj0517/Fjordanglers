import type { ReactNode } from 'react'
import { Link } from '@/components/ui/link'
import type { Week, WeekColumn, WeekPoint } from '@fa/core/money/screens'
import { CHART_GRID, ChartCard, changeOf, Delta, Lines, Nothing, Progress, Spark, wholeEuros, type Ink } from '@/components/numbers/charts'
import { SECTION_TITLE } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { Tile } from '@/components/ui/tile'
import { dayText, euros, leftOut, monthName, spaced, weekText } from '@/lib/money-text'
import { EditGoals } from './edit-goals'

const NOTE = 'text-[12.5px] text-muted'

interface GoalProps {
  label: string
  /** What we have and what we want, in words and as numbers; without a goal there is no bar. */
  now:   string
  goal:  { text: string; value: number; reached: number } | null
  ink:   Ink
  note?: ReactNode
  late?: boolean
}

function Goal({ label, now, goal, ink, note, late = false }: GoalProps) {
  return (
    <li data-goal={label} className="flex flex-col gap-1.5 text-[13px]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-semibold">{label}</span>
        <span><b>{now}</b>{goal != null && <span className="text-muted"> / {goal.text}</span>}</span>
      </div>
      {goal != null && <Progress value={goal.reached} goal={goal.value} ink={ink} tip={`${label}: ${now} / ${goal.text}`} />}
      {(note != null || goal == null) && (
        <p className={`text-[12.5px] ${late ? 'text-danger' : 'text-muted'}`}>
          {note}{note != null && goal == null && ' · '}{goal == null && <Link href="/week?edit=goals" scroll={false} className="underline">Set a goal</Link>}
        </p>
      )}
    </li>
  )
}

const TILES: { label: string; ink: Ink; of: (week: WeekColumn) => number; text: (value: number) => string; cost?: boolean }[] = [
  { label: 'Inquiries', ink: 'new', of: w => w.inquiries, text: String },
  { label: 'Offers', ink: 'offer', of: w => w.offers, text: String },
  { label: 'Paid', ink: 'paid', of: w => w.paid, text: String },
  { label: 'Ad spend', ink: 'guide', of: w => w.adSpend.cents, text: euros, cost: true },
]

export function WeekScreen({ data, editing }: { data: Week; editing: boolean }) {
  const { goals, aheadCents, weeks } = data
  const noRate = data.earned.noRate + data.now.adSpend.noRate + data.before.adSpend.noRate
  const adsNoRate = weeks.reduce((sum, w) => sum + w.adSpend.noRate, 0)
  const labels = weeks.map(w => dayText(w.from, String(data.year)))
  const of = (pick: (week: WeekPoint) => number) => weeks.map(pick)
  const over = goals.adsMaxPercent != null && data.adsPercent != null && data.adsPercent > goals.adsMaxPercent
  return (
    <>
      <PageHeader crumbs={[['Week']]} label="Only for the owner" title={`Week ${weekText(data.week)}`} sub={`vs ${weekText(data.weekBefore)}`} />
      <PageBody>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-section="week">
          {TILES.map(tile => (
            <Tile key={tile.label} label={tile.label} value={<span data-value="now">{tile.text(tile.of(data.now))}</span>}>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Delta value={changeOf(tile.of(data.now), tile.of(data.before))} cost={tile.cost} />
                <span className={NOTE}>week before: <span data-value="before">{tile.text(tile.of(data.before))}</span></span>
              </span>
              <span className="mt-auto"><Spark values={of(tile.of)} ink={tile.ink} /></span>
            </Tile>
          ))}
        </div>
        {noRate > 0 && <p className={NOTE}>{leftOut(noRate)}</p>}
        <div className={CHART_GRID}>
          <ChartCard title="Goals" sub="This year, this month and the last three months">
            <ul className="flex flex-col gap-4">
              <Goal
                label={`Earned ${data.year}`} ink="paid"
                now={goals.earnedEurCents == null ? euros(data.earned.cents) : spaced(data.earned.cents / 100)}
                goal={goals.earnedEurCents == null ? null : { text: euros(goals.earnedEurCents), value: goals.earnedEurCents, reached: data.earned.cents }}
                late={aheadCents != null && aheadCents < 0}
                note={aheadCents == null ? null : `${aheadCents < 0 ? 'behind' : 'ahead'} by ${euros(Math.abs(aheadCents))}`}
              />
              <Goal
                label={`Bookings ${monthName(data.month)}`} ink="paid" now={String(data.bookings)}
                goal={goals.bookingsPerMonth == null ? null : { text: String(goals.bookingsPerMonth), value: goals.bookingsPerMonth, reached: data.bookings }}
              />
              {/* Above the goal the bar is full and red (tj, 2026-12-26). */}
              <Goal
                label="Ads vs earnings" ink={over ? 'bad' : 'guide'} now={data.adsPercent == null ? '—' : `${data.adsPercent}%`} note="last 3 months"
                goal={goals.adsMaxPercent == null ? null : { text: `max ${goals.adsMaxPercent}%`, value: goals.adsMaxPercent, reached: data.adsPercent ?? 0 }}
              />
            </ul>
          </ChartCard>
          <ChartCard title="Inquiries and offers" sub="12 full weeks, by their first day" legend={[{ name: 'Inquiries', ink: 'new' }, { name: 'Offers', ink: 'offer' }]}>
            {weeks.every(w => w.inquiries === 0 && w.offers === 0)
              ? <Nothing>No inquiries and no offers in these weeks.</Nothing>
              : <Lines title="Inquiries and offers" labels={labels} series={[{ name: 'inquiries', ink: 'new', values: of(w => w.inquiries) }, { name: 'offers', ink: 'offer', values: of(w => w.offers) }]} />}
          </ChartCard>
          <ChartCard title="Ad spend" sub="EUR, 12 full weeks, by their first day">
            {weeks.every(w => w.adSpend.cents === 0)
              ? <Nothing>No ads in these weeks.</Nothing>
              : <Lines title="Ad spend" labels={labels} format={wholeEuros} series={[{ name: 'ad spend', ink: 'guide', values: of(w => Math.round(w.adSpend.cents / 100)) }]} />}
            {adsNoRate > 0 && <p className={NOTE}>{leftOut(adsNoRate)}</p>}
          </ChartCard>
        </div>
        <section className="flex flex-col gap-2">
          <h2 className={SECTION_TITLE}>Goals for {data.year}</h2>
          <div><EditGoals year={data.year} goals={goals} open={editing} /></div>
        </section>
      </PageBody>
    </>
  )
}
