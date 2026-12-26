/**
 * What Week and Ads read for their charts (FA-A.44), on the real local database, as the owner. "Today" is a
 * Sunday in May 2019, so nothing else on the stack is in the periods asked for: on that day three months are
 * two days shorter than twelve full weeks.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'

const TODAY = '2019-05-19'
const FIRST_WEEK = '2019-02-18'
const QUARTER = '2019-02-20'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@fa/core/inquiries/dates', async (original) => ({ ...(await original<typeof import('@fa/core/inquiries/dates')>()), warsawToday: () => '2019-05-19' }))

import { readAdsScreen, readWeek } from '@fa/core/money/read'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { signIn } from '@/actions/auth'

const db = createServiceClient()
const campaign = `Reads ${randomUUID().slice(0, 8)}`
let remove: () => Promise<void>

beforeAll(async () => {
  // Just after midnight in Warsaw on the first Monday, the evening before it, and a payment of this quarter.
  const made = await createTestInquiries([
    { row: { created_at: '2019-02-17T23:30:00Z' } }, { row: { created_at: '2019-02-17T22:30:00Z' } },
    { row: { created_at: '2019-05-06T10:00:00Z', status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2019-05-07T10:00:00Z', deposit_amount_cents: 10_000, deposit_currency: 'EUR', deposit_eur_rate: 1, deposit_eur_rate_at: '2019-05-07T10:00:00Z' } },
  ])
  remove = made.remove
  const days = [[FIRST_WEEK, 40], ['2019-02-19', 80], [QUARTER, 120], ['2019-02-17', 4000]] as const
  // A rate cannot be removed by the app; the local stack keeps it.
  await db.from('daily_rates').upsert(days.map(([day]) => ({ day, currency: 'PLN', per_eur: 4, published_on: day })), { ignoreDuplicates: true }).throwOnError()
  await db.from('ad_campaigns').insert(days.map(([date, spend]) => ({ date, spend, campaign_name: campaign, platform: 'google_ads', clicks: 0, impressions: 0, avg_cpc: 0 }))).throwOnError()

  const form = new FormData()
  form.set('email', 'admin@seed.test')
  form.set('password', 'seed-admin-password-2026')
  await expect(signIn({ email: '', errors: {} }, form)).rejects.toThrow('NEXT_REDIRECT')
})
afterAll(async () => {
  await remove()
  await db.from('ad_campaigns').delete().eq('campaign_name', campaign)
})

it('Week: the first of the twelve weeks is read whole, while "Ads vs earnings" keeps its three months', async () => {
  const week = await readWeek()
  expect([week.week, week.weeks[0].from]).toEqual([{ from: '2019-05-06', to: '2019-05-12' }, FIRST_WEEK])
  expect(week.weeks[0]).toMatchObject({ inquiries: 1, adSpend: { cents: 1000 + 2000 + 3000, noRate: 0 } })
  // Only the day inside the three months: 30 € of 100 €.
  expect(week.adsPercent).toBe(30)
})

it('Ads: the period before is read as well', async () => {
  const ads = await readAdsScreen({ from: '2019-02-18', to: '2019-02-19' })
  expect(ads.totals).toMatchObject({ inquiries: 1, spend: { cents: 3000 }, bookings: 0, costPerBooking: null })
  expect(ads.previous).toMatchObject({ inquiries: 1, spend: { cents: 100_000 } })
  expect(ads.series.points.map(p => p.spend.cents)).toEqual([1000, 2000])
})
