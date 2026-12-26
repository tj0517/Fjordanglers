/**
 * Destinations and Quality (FA-A.41), against the real local Auth and database: who opens them and calls
 * what reads them, what Krzychu sees in "Compare", and that both agree with rows made here. Fakes: Next's
 * request scope only.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/destinations', useRouter: () => ({ refresh: () => {}, push: () => {} }),
}))
vi.mock('@fa/db/server', async (original) => {
  const real = await original<typeof import('@fa/db/server')>()
  return { ...real, createServiceClient: vi.fn(real.createServiceClient) }
})

import { readDestinations } from '@fa/core/destinations/read'
import { readAdsScreen, readCountryComparison, readFinances, readWeek } from '@fa/core/money/read'
import { readQuality } from '@fa/core/quality/read'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'
import { signIn } from '@/actions/auth'
import AdsPage from '@/app/(panel)/ads/page'
import DestinationsPage from '@/app/(panel)/destinations/page'
import FinancesPage from '@/app/(panel)/finances/page'
import QualityPage from '@/app/(panel)/quality/page'
import WeekPage from '@/app/(panel)/week/page'
import { periodOf, readyMessageOf } from '@/lib/search-params'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const STAFF_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'

const db = createServiceClient()
const tag = randomUUID().slice(0, 8)
const guideId = randomUUID()
/** A country nobody else's test asks for. */
const ELSEWHERE = `Atlantis ${tag}`
/** A month no other test writes to: the files run side by side on one database. */
const DAY = '2018-03-10'
const RANGE = { from: '2018-03-01', to: '2018-03-31' }
let guideUser: RoleTestUser
let ids: string[]
let remove: () => Promise<void>

function must({ error }: { error: { message: string } | null }) {
  if (error != null) throw new Error(error.message)
}

beforeAll(async () => {
  guideUser = await createRoleTestUser('guide')
  must(await db.from('guides').insert({ id: guideId, full_name: `Quality Guide ${tag}`, country: 'Denmark', slug: `quality-${tag}`, status: 'active', is_hidden: true }))
  const paid = {
    status: 'completed', stage_reached: 'deposit_paid', created_at: `${DAY}T10:00:00Z`, deposit_paid_at: `${DAY}T10:00:00Z`,
    deposit_amount_cents: 12300, deposit_currency: 'EUR', deposit_eur_rate: 1, deposit_eur_rate_at: `${DAY}T10:00:00Z`, trip_country: 'Denmark',
  } as const
  const made = await createTestInquiries([
    { row: { ...paid, angler_name: `Ask ${tag}`, assigned_guide_id: guideId } },
    { row: { ...paid, angler_name: `Left ${tag}`, assigned_guide_id: guideId } },
    { row: { ...paid, angler_name: `Nobody ${tag}` } },
    { row: { angler_name: `Elsewhere ${tag}`, trip_country: 'Iceland', created_at: `${DAY}T10:00:00Z` }, ai: { trip_location: `${ELSEWHERE}, a lake` } },
  ])
  ids = made.ids
  remove = made.remove
  // 85 PLN of ads on Denmark at 4.25: 20 €. A rate cannot be removed by the app; the local stack keeps it.
  must(await db.from('daily_rates').upsert({ day: DAY, currency: 'PLN', per_eur: 4.25, published_on: DAY }, { ignoreDuplicates: true }))
  must(await db.from('ad_campaigns').insert({ campaign_name: `Campaign ${tag}`, date: DAY, spend: 85, platform: 'google_ads', clicks: 0, impressions: 0, avg_cpc: 0 }))
  must(await db.from('ad_campaign_countries').insert({ campaign_name: `Campaign ${tag}`, country: 'Denmark', set_by: STAFF_ID }))
  // One review of a trip with a guide, one without; one problem with a guide, one without, one closed.
  for (const inquiry_id of [ids[1], ids[2]]) must(await db.from('reviews').insert({ inquiry_id, token: randomUUID(), submitted_at: new Date().toISOString() }))
  must(await db.from('trip_incidents').insert([
    { inquiry_id: ids[0], guide_id: guideId, what: `Lost net ${tag}`, opened_by: STAFF_ID, opened_at: '2018-03-12T10:00:00Z', outcome: 'Found', resolved_at: '2018-03-13T10:00:00Z', resolved_by: STAFF_ID },
    { inquiry_id: ids[2], guide_id: null, what: `No boat ${tag}`, opened_by: STAFF_ID, opened_at: '2018-03-11T10:00:00Z', outcome: null, resolved_at: null, resolved_by: null },
  ]))
})
afterAll(async () => {
  await remove()
  await db.from('ad_campaign_countries').delete().eq('campaign_name', `Campaign ${tag}`)
  await db.from('ad_campaigns').delete().eq('campaign_name', `Campaign ${tag}`)
  await db.from('guides').delete().eq('id', guideId)
  await guideUser.remove()
})
beforeEach(() => { jar.clear(); vi.clearAllMocks() })

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
  vi.clearAllMocks()
}
const query = (search: Record<string, string> = {}) => ({ searchParams: Promise.resolve(search) })
const destinations = async (search?: Record<string, string>) => renderToStaticMarkup(await DestinationsPage(query(search)))
const quality = async () => renderToStaticMarkup(await QualityPage({}))
const READS = { readDestinations, readQuality, readCountryComparison: () => readCountryComparison({}) }

describe.each<[string, () => { email: string; password: string } | null, string]>([
  ['a guide', () => guideUser, 'staff role required'], ['an angler', () => ANGLER, 'staff role required'], ['no session', () => null, 'Not authenticated'],
])('RED: %s', (_who, account, refusal) => {
  it('opens neither screen, gets nothing from what reads them, and nothing is read', async () => {
    const who = account()
    if (who != null) await signInAs(who)
    expect([await destinations(), await quality()]).toEqual(['', ''])
    for (const [name, read] of Object.entries(READS)) await expect(read(), name).rejects.toThrow(refusal)
    expect(createServiceClient).not.toHaveBeenCalled()
  })
})

describe('what an address may ask for', () => {
  it('a preset or two real dates; anything else counts as not given', () => {
    expect(periodOf({ period: 'last_7_days' })).toEqual({ period: 'last_7_days' })
    expect(periodOf({ from: '2026-11-01', to: '2026-11-30', table: 'inquiries' })).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    for (const search of [{ period: "x' or 1=1" }, { from: '2026-02-30' }, { period: ['today', 'all_time'], to: '1' }]) {
      expect(Object.values(periodOf(search)).filter(value => value != null)).toEqual([])
    }
  })
  it('one of the two ready messages, or none', () => {
    expect([{ message: 'review' }, { message: 'after-trip' }, { message: 'other' }, { message: ['review', 'review'] }, {}].map(readyMessageOf)).toEqual(['review', 'after-trip', null, null, null])
  })
})

describe('staff@seed.test', () => {
  beforeEach(() => signInAs(STAFF))

  it('sees the amounts in "Compare", and nothing of a campaign, a payment or a client', async () => {
    const html = await destinations(RANGE)
    const row = /<tr data-country="Denmark">.*?<\/tr>/.exec(html.slice(html.indexOf('data-table="compare"')))?.[0].replace(/<[^>]*>/g, '|')
    expect(row).toMatch(/Denmark\|+3\|+3\|+369 €\|+20 €/)
    expect(html).not.toContain('Campaign ')
    for (const name of ['Ask', 'Left', 'Nobody']) expect(html).not.toContain(`${name} ${tag}`)
    const comparison = await readCountryComparison(RANGE)
    expect(Object.keys(comparison).sort()).toEqual(['noRate', 'period', 'rows'])
    // Nor the totals, the series or the comparison the owner has on Ads (FA-A.44).
    for (const row of comparison.rows) expect(Object.keys(row).sort()).toEqual(['bookings', 'country', 'earnedCents', 'inquiries', 'spendCents'])
  })

  it('RED: is still refused Ads, Finances and Week', async () => {
    for (const page of [() => AdsPage(query()), () => FinancesPage({}), () => WeekPage(query())]) {
      const html = renderToStaticMarkup(await page())
      expect(html).toContain('No access')
      expect(html).not.toContain('€')
    }
    for (const read of [() => readAdsScreen({}), readFinances, readWeek]) await expect(read()).rejects.toThrow('admin role required')
    expect(createServiceClient).not.toHaveBeenCalled()
  })
})

describe('admin@seed.test', () => {
  beforeEach(() => signInAs(ADMIN))

  it('"Compare" equals Ads for the same period', async () => {
    const [ads, compare] = [await readAdsScreen(RANGE), await readCountryComparison(RANGE)]
    expect(ads.rows.find(r => r.country === 'Denmark')).toMatchObject({ inquiries: 3, bookings: 3, earnedCents: 36900, spend: { cents: 2000 } })
    expect(compare.period).toEqual(ads.period)
    const ours = compare.rows.filter(r => ads.rows.some(a => a.country === r.country))
    expect(ours).toEqual(ads.rows.filter(r => r.country != null).map(r => ({
      country: r.country, inquiries: r.inquiries, bookings: r.bookings, earnedCents: r.earnedCents, spendCents: r.spend.cents,
    })))
    for (const row of compare.rows.filter(r => !ours.includes(r))) expect(row).toMatchObject({ inquiries: 0, bookings: 0, earnedCents: 0, spendCents: 0 })
  })

  it('a hidden guide counts; the country read from the conversation wins over the form', async () => {
    const { countries, asked } = await readDestinations()
    expect(countries.find(c => c.country === 'Denmark')!.blocking).toContainEqual(expect.objectContaining({
      kind: 'price_lists', guides: expect.arrayContaining([{ id: guideId, name: `Quality Guide ${tag}` }]),
    }))
    expect(asked).toContainEqual({ country: ELSEWHERE, inquiries: 1 })
    expect(asked.map(a => a.country)).not.toEqual(expect.arrayContaining(['Iceland']))
    const html = await destinations()
    expect(html).toContain(`href="/guides/${guideId}?tab=prices"`)
    expect(html).toContain(ELSEWHERE)
  })

  it('Quality: who is asked, who left a review, open problems first, and what each guide has', async () => {
    const data = await readQuality()
    const mine = (rows: { id: string }[]) => rows.filter(r => ids.includes(r.id)).map(r => r.id)
    expect(mine(data.toAsk)).toEqual([ids[0]])
    expect(mine(data.reviewed).sort()).toEqual([ids[1], ids[2]].sort())
    expect(data.guides.find(g => g.id === guideId)).toEqual({ id: guideId, name: `Quality Guide ${tag}`, trips: 2, problems: 1, reviews: 1 })
    expect(data.problems.filter(p => ids.includes(p.inquiryId)).map(p => [p.what, p.guide, p.resolved != null])).toEqual([
      [`No boat ${tag}`, null, false], [`Lost net ${tag}`, `Quality Guide ${tag}`, true],
    ])
    const html = await quality()
    expect(html).toContain(`href="/inquiries/${ids[0]}?message=review"`)
    expect(html).not.toContain(`href="/inquiries/${ids[1]}?message=review"`)
    expect(html).toContain(`${data.left.reviews} of ${data.left.trips}`)
    expect(html).not.toContain('@inquiry.test')
  })
})
