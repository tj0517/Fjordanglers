/**
 * Week, Finances and Ads in the layout of Numbers (FA-A.44), on invented rows (./money-fixture.ts).
 * BEFORE holds what the screens of FA-A.40 showed for the same rows, copied from their own output before
 * they were rebuilt: every number of theirs has to be here, with the same value.
 */
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/week', useRouter: () => ({ refresh: () => {}, push: () => {} }),
}))

import type { Ads, Finances } from '@fa/core/money/read'
import { costsOf, earnedOf, isBooking, paidOn } from '@fa/core/money/rules'
import { adsSeries, adsTotals, computeAds, computeMonths, computeWeek, computeYear, type AdsRows } from '@fa/core/money/screens'
import { resolvePeriod, type PeriodInput } from '@fa/core/numbers/period'
import { AdsScreen } from '@/components/money/ads-screen'
import { FinancesScreen } from '@/components/money/finances-screen'
import { WeekScreen } from '@/components/money/week-screen'
import { CAMPAIGNS, COSTS, GOALS, INQUIRIES, NO_RATE_DAY, OFFER_DAYS, PAYMENTS, TODAY, rateOf, wordsOf } from './money-fixture'

const NO_COSTS = { rateOf, ads: [], fixed: [], oneOff: [], stripe: [] }
const NO_GOALS = { earnedEurCents: null, bookingsPerMonth: null, adsMaxPercent: null }
const ADS_ROWS: AdsRows = { payments: PAYMENTS, ads: COSTS.ads, rateOf, campaigns: CAMPAIGNS, inquiries: INQUIRIES }

const weekOf = (over: Partial<Parameters<typeof computeWeek>[0]> = {}) =>
  computeWeek({ payments: PAYMENTS, ads: COSTS.ads, rateOf, inquiryDays: INQUIRIES.map(i => i.day), offerDays: OFFER_DAYS, goals: GOALS, ...over }, TODAY)
const yearOf = (rows = { ...COSTS, payments: PAYMENTS }, today = TODAY) => computeYear(rows, computeMonths(rows, today), today)
function financesOf(rows = { ...COSTS, payments: PAYMENTS }, today = TODAY): Finances {
  const months = computeMonths(rows, today)
  return {
    today, months, year: computeYear(rows, months, today),
    refundProblems: [{ inquiryId: 'x', name: 'Refused Client', kind: 'refused' }],
    openOffers: { totalCents: 123_456, noRate: 1, offers: [
      { inquiryId: 'y', name: 'Open One', since: '2026-12-02', amount: { cents: 144_444, currency: 'USD' }, eurCents: 123_456 },
      { inquiryId: 'z', name: 'Open Two', since: '2026-12-03', amount: { cents: 90_000, currency: 'NZD' }, eurCents: null },
    ] },
    fixedFees: rows.fixed, oneOff: rows.oneOff,
  }
}
function adsOf(input: PeriodInput = { period: 'last_4_weeks' }, all = ADS_ROWS): Ads {
  const period = resolvePeriod(input, TODAY)
  const rows = computeAds(all, period)
  return {
    period, rows, totals: adsTotals(rows), series: adsSeries(all, period),
    previous: period.previous == null ? null : adsTotals(computeAds(all, period.previous)),
    noRate: rows.reduce((sum, r) => sum + r.noRate + r.spend.noRate, 0),
    campaigns: [{ name: 'nobody', country: null }, { name: 'ice', country: 'Iceland' }],
  }
}

const show = {
  week: (data = weekOf(), editing = false) => renderToStaticMarkup(<WeekScreen data={data} editing={editing} />),
  finances: (data = financesOf()) => renderToStaticMarkup(<FinancesScreen data={data} />),
  ads: (data = adsOf()) => renderToStaticMarkup(<AdsScreen data={data} year="2026" />),
}
/** The words of one tile, goal, chart or month: from its mark to the next one of the same kind. */
function part(html: string, mark: 'tile' | 'goal' | 'chart', name: string): string {
  const from = html.indexOf(`data-${mark}="${name}"`)
  expect(from, `${mark} ${name}`).toBeGreaterThan(-1)
  const next = html.indexOf(`data-${mark}="`, from + 1)
  const text = html.slice(from, next < 0 ? undefined : html.lastIndexOf('<', next))
  return wordsOf(text.slice(text.indexOf('>') + 1))
}
const deltaOf = (html: string, tile: string) => {
  const [, tone, text] = new RegExp(`data-tile="${tile}".*?data-delta="(\\w+)"[^>]*>([^<]*)<`).exec(html) ?? []
  return [tone, text]
}

describe('every number of the screens before FA-A.44, with the same value', () => {
  it('Week', () => {
    const html = show.week()
    expect(html).toContain('>Week 14–20 Dec</h1>')
    for (const [tile, now, before] of [['Inquiries', '17', '13'], ['Offers', '9', '6'], ['Paid', '3', '2'], ['Ad spend', '152 €', '158 €']]) {
      expect(part(html, 'tile', tile)).toMatch(new RegExp(`^\\|${tile}\\|${now}\\|.*\\|week before: \\|${before}\\|`))
    }
    expect(part(html, 'goal', 'Earned 2026')).toBe('|Earned 2026|5 805| / 36 500 €|behind by 30 095 €|')
    expect(part(html, 'goal', 'Bookings Dec')).toBe('|Bookings Dec|5| / 16|')
    expect(part(html, 'goal', 'Ads vs earnings')).toContain('|Ads vs earnings|18%| / max 10%|last 3 months|')
    expect(wordsOf(html)).toContain('|2 without a known amount in EUR, not in the sums.|')
    expect(wordsOf(html)).toContain('|Edit goals|')
  })

  it('Finances: every month with its payments and costs, open offers, fees, one-off costs, refunds to check', () => {
    const words = wordsOf(show.finances())
    const BEFORE = [
      '|Month|Earned|Costs|Left|',
      '|Dec 2026|2 refunds|2 896 €|451 €|2 445 €|Payments|Client p3|333 €|20 Dec · 333.33 EUR|Client p4|0 €|18 Dec · 555.00 EUR · refund 555.00 EUR, 19 Dec · not a booking|Client p2|600 €|17 Dec · 700.49 EUR · refund 100.00 EUR, 19 Dec|Client p1|950 €|15 Dec · 1111.11 USD|Client p6|201 €|10 Dec · 200.51 EUR|Client p5|812 €|8 Dec · 812.34 EUR|Costs|Google Ads|309 €|Stripe fees|14 €|Office|25 €|Tool|103 €|1 without a known amount in EUR, not in the sums.|',
      '|Nov 2026|0 €|292 €|-292 €|Payments|No payments|Costs|Office|25 €|Tool|103 €|Photos|164 €|',
      '|Oct 2026|1 500 €|325 €|1 176 €|Payments|Client p8|—|6 Oct · 900.00 NZD|Client p7|1 500 €|5 Oct · 1500.49 EUR|Costs|Google Ads|194 €|Stripe fees|2 €|Office|25 €|Tool|103 €|1 without a known amount in EUR, not in the sums.|',
      '|Sep 2026|0 €|437 €|-437 €|Payments|No payments|Costs|Google Ads|309 €|Office|25 €|Tool|103 €|',
      '|Aug 2026|988 €|128 €|860 €|Payments|Client p9|988 €|20 Aug · 987.65 EUR|Costs|Office|25 €|Tool|103 €|',
      '|Jul 2026|0 €|103 €|-103 €|Payments|No payments|Costs|Tool|103 €|',
      '|Jun 2026|0 €|1 303 €|-1 303 €|Payments|No payments|Costs|Google Ads|1 200 €|Tool|103 €|',
      '|May 2026|420 €|103 €|317 €|Payments|Client p10|420 €|11 May · 420.42 EUR|Costs|Tool|103 €|',
      ...['Apr', 'Mar', 'Feb', 'Jan'].map(m => `|${m} 2026|0 €|0 €|0 €|Payments|No payments|Costs|No costs|`),
      '|Dec 2025|3 000 €|250 €|2 750 €|Payments|Client p12|3 000 €|30 Dec 2025 · 3000.00 EUR|Costs|Google Ads|250 €|',
      '|Nov 2025|2 000 €|0 €|2 000 €|Payments|Client p11|2 000 €|3 Nov 2025 · 2000.00 EUR|Costs|No costs|',
      '|Together|1 235 €|Open One|1 235 €|since 2 Dec · 1444.44 USD|Open Two|—|since 3 Dec · 900.00 NZD|1 without a known amount in EUR, not in the sums.|',
      '|Tool|412.34 PLN a month|since May 2026|Change amount|Switch off|Office|1200.50 PLN a year|since Aug 2026|Change amount|Switch off|Add a fixed fee|',
      '|Photos|654.32 PLN|10 Nov|Remove|Add a one-off cost|',
      '|Refused Client|A refund made in Stripe does not fit the deposit, so it is not counted.|',
    ]
    for (const line of BEFORE) expect(words).toContain(line)
  })

  it('Ads: every country in the table and on a phone, the note, and the campaigns', () => {
    const words = wordsOf(show.ads())
    const BEFORE = [
      ['Iceland', '152 €', '18', '2 · 1 from ads', '1 150 €', '76 € · 152 € from ads'],
      ['Patagonia', '68 €', '6', '2 · 1 from ads', '1 413 €', '34 € · 68 € from ads'],
      ['Norway', '0 €', '0', '0 · 0 from ads', '0 €', '— · — from ads'],
      ['Finland', '0 €', '4', '0 · 0 from ads', '0 €', '— · — from ads'],
      ['Not assigned', '90 €', '2', '1 · 0 from ads', '333 €', '90 € · — from ads'],
    ]
    const COLUMNS = ['Spend', 'Inquiries', 'Bookings', 'Earned', 'Cost per booking']
    for (const [country, ...cells] of BEFORE) {
      expect(words).toContain(`|${country}|${cells.join('|')}|`)
      expect(words).toContain(`|${country}|${cells.map((cell, i) => `${COLUMNS[i]}|${cell}`).join('|')}|`)
    }
    expect(words).toContain('|28 Nov – 25 Dec|')
    expect(words).toContain('unlike in Numbers. 1 without a known amount in EUR, not in the sums.|Campaigns|Campaign|Country|nobody|Not assigned|')
  })
})

describe('the charts add up to the tiles, in cents', () => {
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

  it('Finances: the months to Earned, Costs and Left, and the kinds of cost to Costs', () => {
    const year = yearOf()
    // Counted here a second time, straight from the rows.
    const earned = sum(PAYMENTS.filter(p => paidOn(p) >= '2026-01-01').map(p => earnedOf(p) ?? 0))
    const costs = sum(costsOf(COSTS, PAYMENTS, TODAY).filter(c => c.day >= '2026-01-01').map(c => c.cents ?? 0))
    expect(earned % 100 !== 0 && costs % 100 !== 0).toBe(true)
    expect([year.earned.cents, year.costs.cents, year.leftCents]).toEqual([earned, costs, earned - costs])
    expect([sum(year.months.map(m => m.earnedCents)), sum(year.months.map(m => m.costsCents)), sum(year.months.map(m => m.leftCents))]).toEqual([earned, costs, earned - costs])
    expect(sum(year.kinds.map(k => k.cents))).toBe(costs)
    expect(year.kinds.map(k => k.kind)).toEqual(['ads', 'stripe', 'fixed', 'one_off'])
    expect([year.earned.noRate, year.costs.noRate]).toEqual([1, 1])
    // Jan–Dec, the losses below zero.
    expect(year.months).toHaveLength(12)
    expect(year.months.filter(m => m.leftCents < 0).map(m => m.month)).toEqual(['2026-06', '2026-07', '2026-09', '2026-11'])
  })

  it('Ads: the countries with "Not assigned", and the buckets, to Spend, Inquiries, Bookings and Earned; the cost per booking is no sum', () => {
    for (const input of [{ period: 'last_4_weeks' }, { period: 'last_3_months' }, { period: 'all_time' }, { from: '2026-12-10', to: '2026-12-18' }]) {
      const period = resolvePeriod(input, TODAY)
      const { rows, totals, series } = adsOf(input)
      const paid = PAYMENTS.filter(p => (period.from == null || paidOn(p) >= period.from) && paidOn(p) <= period.to)
      const ads = COSTS.ads.filter(a => a.day !== NO_RATE_DAY && (period.from == null || a.day >= period.from) && a.day <= period.to)
      const expected = {
        spend: sum(ads.map(a => Math.round(a.plnCents / 4))), earned: sum(paid.map(p => earnedOf(p) ?? 0)), bookings: paid.filter(isBooking).length,
        inquiries: INQUIRIES.filter(i => (period.from == null || i.day >= period.from) && i.day <= period.to).length,
      }
      expect({ spend: totals.spend.cents, earned: totals.earnedCents, bookings: totals.bookings, inquiries: totals.inquiries }).toEqual(expected)
      expect(rows.at(-1)?.country).toBeNull()
      for (const parts of [rows, series.points]) {
        expect({ spend: sum(parts.map(r => r.spend.cents)), earned: sum(parts.map(r => r.earnedCents)), bookings: sum(parts.map(r => r.bookings)), inquiries: sum(parts.map(r => r.inquiries)) }).toEqual(expected)
      }
      expect(totals.costPerBooking).toBe(Math.round(expected.spend / expected.bookings))
    }
    const { rows, totals } = adsOf()
    expect(totals.costPerBooking).not.toBe(sum(rows.map(r => r.costPerBooking ?? 0)))
  })

  it('Week: twelve full weeks in a row, the last one equal to the tiles, the one before to "week before"', () => {
    const week = weekOf()
    expect(week.weeks).toHaveLength(12)
    expect(week.weeks[11]).toEqual({ ...week.week, ...week.now })
    expect(week.weeks[10]).toEqual({ ...week.weekBefore, ...week.before })
    expect(week.weeks[0]).toEqual({ from: '2026-09-28', to: '2026-10-04', inquiries: 5, offers: 1, paid: 0, adSpend: { cents: 5864, noRate: 0 } })
  })
})

describe('the change beside a number', () => {
  it('Week: more ad spend is worse, less is better; the rest the other way round', () => {
    const html = show.week()
    expect(['Inquiries', 'Offers', 'Paid', 'Ad spend'].map(t => deltaOf(html, t))).toEqual([['up', '▲ +31%'], ['up', '▲ +50%'], ['up', '▲ +50%'], ['up', '▼ −4%']])
    const ads = (now: number) => show.week(weekOf({ ads: [{ day: '2026-12-14', campaign: 'c', plnCents: now }, { day: '2026-12-07', campaign: 'c', plnCents: 10_000 }] }))
    expect([11_000, 12_000, 12_100, 10_000, 5_000].map(now => deltaOf(ads(now), 'Ad spend'))).toEqual([['down', '▲ +10%'], ['down', '▲ +20%'], ['bad', '▲ +21%'], ['flat', '0%'], ['up', '▼ −50%']])
    const fewer = show.week(weekOf({ inquiryDays: ['2026-12-14', '2026-12-07', '2026-12-08'] }))
    expect(deltaOf(fewer, 'Inquiries')).toEqual(['bad', '▼ −50%'])
  })

  it('Finances: against the same days of the year before; what came later that year does not count', () => {
    expect(yearOf().previous).toEqual({ from: '2025-01-01', to: '2025-12-25', earnedCents: 200_000, costsCents: 25_000, leftCents: 175_000 })
    const html = show.finances()
    expect(html).toContain('1 Jan – 25 Dec vs 1 Jan 2025 – 25 Dec 2025')
    expect(['Earned 2026', 'Costs 2026', 'Left 2026'].map(t => deltaOf(html, t))).toEqual([['up', '▲ +190%'], ['bad', '▲ +1157%'], ['up', '▲ +52%']])
    expect(part(html, 'tile', 'Open offers')).toMatch(/^\|Open offers\|1 235 €\|waiting for payment/)
  })

  it('a dash when there was nothing, or less than nothing, a year ago; never a percentage of it', () => {
    const alone = { ...COSTS, ads: COSTS.ads.filter(a => a.day >= '2026'), payments: PAYMENTS.filter(p => p.paidAt >= '2026') }
    const loss = { ...COSTS, payments: alone.payments }
    expect(yearOf(loss).previous.leftCents).toBe(-25_000)
    const [first, second] = [show.finances(financesOf(alone)), show.finances(financesOf(loss))]
    expect(['Earned 2026', 'Costs 2026', 'Left 2026'].map(t => deltaOf(first, t)[1])).toEqual(['—', '—', '—'])
    expect(deltaOf(second, 'Left 2026')).toEqual(['flat', '—'])
  })

  it('part of last year is enough for a percentage (tj, 2026-12-26)', () => {
    const today = '2027-06-10'
    const rows = { ...NO_COSTS, payments: PAYMENTS }
    expect(yearOf(rows, today).previous).toMatchObject({ from: '2026-01-01', to: '2026-06-10', earnedCents: 42_042 })
    expect(yearOf(rows, '2027-02-01').previous.earnedCents).toBe(0)
    expect(yearOf(rows, '2028-02-29').previous.to).toBe('2027-02-28')
  })

  it('Ads: against the period of the same length before; All time compares with nothing', () => {
    const html = show.ads(adsOf({ from: '2026-12-14', to: '2026-12-20' }))
    expect(html).toContain('14 Dec – 20 Dec')
    expect(html).toContain('vs 7 Dec – 13 Dec')
    expect(['Spend', 'Inquiries', 'Bookings', 'Earned', 'Cost per booking'].map(t => deltaOf(html, t)[0])).toEqual(['up', 'up', 'up', 'up', 'up'])
    expect(deltaOf(html, 'Cost per booking')[1]).toBe('▼ −36%')
    expect(show.ads(adsOf({ period: 'all_time' }))).not.toContain('data-delta')
  })
})

describe('nothing to show', () => {
  const nothing = { ...NO_COSTS, payments: [] }

  it('Week without goals and data: "Set a goal" three times, no bar, dashes, no empty chart', () => {
    const html = show.week(weekOf({ payments: [], ads: [], inquiryDays: [], offerDays: [], goals: NO_GOALS }))
    expect(html.match(/Set a goal/g)).toHaveLength(3)
    expect(html).not.toContain('data-fill')
    expect(html).not.toContain('<path')
    expect(['Inquiries', 'Offers', 'Paid', 'Ad spend'].map(t => deltaOf(html, t)[1])).toEqual(['—', '—', '—', '—'])
    expect(html).toContain('No inquiries and no offers in these weeks.')
    expect(html).toContain('No ads in these weeks.')
    expect(html).not.toMatch(/NaN|Infinity|undefined/)
  })

  it('a goal: its bar fills up, never past the end; ads over the limit are full and red (tj, 2026-12-26)', () => {
    const fills = (goals: Partial<typeof GOALS>, over = {}) => [...show.week(weekOf({ goals: { ...GOALS, ...goals }, ...over })).matchAll(/data-fill="(\w+)" style="width:([\d.]+)%"/g)].map(([, ink, width]) => [ink, Math.round(Number(width))])
    expect(fills({})).toEqual([['paid', 16], ['paid', 31], ['bad', 100]])
    expect(fills({ earnedEurCents: 100_000, bookingsPerMonth: 5, adsMaxPercent: 18 })).toEqual([['paid', 100], ['paid', 100], ['guide', 100]])
    expect(fills({ adsMaxPercent: 36 })[2]).toEqual(['guide', 50])
    expect(fills({}, { payments: [] })[2]).toEqual(['guide', 0])
  })

  it('Finances in January and without anything; a month without payments is a gap, not an error', () => {
    const html = show.finances(financesOf(nothing, '2027-01-05'))
    expect(yearOf(nothing, '2027-01-05').months).toEqual([{ month: '2027-01', earnedCents: 0, costsCents: 0, leftCents: 0 }])
    expect(html).toContain('No payments and no costs this year yet.')
    expect(html).toContain('No costs this year yet.')
    expect(html).not.toMatch(/NaN|Infinity|undefined/)
    // The list goes back to earlier years, the charts do not.
    const january = financesOf({ ...COSTS, payments: PAYMENTS }, '2027-01-05')
    expect([january.year.months.length, january.months.length]).toEqual([1, 15])
  })

  it('Ads in a period without ads, and one without any data', () => {
    const quiet = show.ads(adsOf({ from: '2026-08-15', to: '2026-08-25' }))
    expect(part(quiet, 'tile', 'Spend')).toContain('|0 €|')
    expect(part(quiet, 'chart', 'Spend and earned')).toContain('988 €')
    const empty = show.ads(adsOf({}, { ...ADS_ROWS, payments: [], ads: [], inquiries: [] }))
    for (const text of ['No ads and no earnings in this period.', 'No inquiries in this period.', 'No bookings in this period.']) expect(empty).toContain(text)
    expect(part(empty, 'tile', 'Cost per booking')).toContain('|—|')
    expect(empty + quiet).not.toMatch(/NaN|Infinity|undefined/)
  })

  it('a missing rate is counted on the tile it is missing from', () => {
    const html = show.finances()
    for (const tile of ['Earned 2026', 'Costs 2026']) expect(part(html, 'tile', tile)).toContain('1 without a known amount in EUR, not in the sums.')
    expect(part(show.ads(), 'tile', 'Spend')).toContain('1 without a known amount')
  })
})

describe('how the charts draw it', () => {
  const paths = (html: string, chart: string) => {
    const from = html.indexOf(`data-chart="${chart}"`)
    return [...html.slice(from, html.indexOf('</svg>', from)).matchAll(/ d="M([\d.]+) ([\d.]+)V[\d.]+q0 (-?)[^"]*"><title>([^<]*)</g)].map(([, x, from, minus, title]) => ({ x: Number(x), from: Number(from), goesUp: minus === '-', title }))
  }

  it('Left: a loss hangs below the zero line, a gain stands on it', () => {
    const bars = paths(show.finances(), 'Left')
    expect(bars.map(b => b.title)).toContain('Jun · Left: -1 303 €')
    const zero = bars[0].from
    for (const bar of bars) {
      expect(bar.from).toBe(zero)
      expect(bar.goesUp, bar.title).toBe(!bar.title.includes('-'))
    }
  })

  it('Earned and costs stand side by side on one line, never on top of each other', () => {
    const december = paths(show.finances(), 'Earned and costs').filter(b => b.title.startsWith('Dec'))
    expect(december.map(b => b.title)).toEqual(['Dec · Earned: 2 896 €', 'Dec · Costs: 451 €'])
    expect(december[0].from).toBe(december[1].from)
    expect(december[1].x).toBeGreaterThan(december[0].x)
  })
})
