/**
 * Numbers (FA-A.28) on seeded inquiries and events, against the real local database, read through the
 * guarded readNumbers() as the owner. The inquiries came in in 2020, so nothing else on the stack is in
 * the periods asked for.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { readNumbers } from '@fa/core/numbers/read'
import { signIn } from '@/actions/auth'
import NumbersPage from '@/app/(panel)/numbers/page'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026', id: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01' }
const MARCH = { from: '2020-03-01', to: '2020-03-31' }

type Facts = Record<string, string | number>
type Change = [from: string | null, to: string, facts?: Facts]
type Seed = {
  name: string
  row: Record<string, unknown>
  changes?: Change[]
  offer?: { cents: number; currency: string }
}
const deposit = (cents: number, currency: string, rate: number) => ({
  deposit_paid_at: '2020-04-03T10:00:00Z', deposit_amount_cents: cents, deposit_currency: currency,
  deposit_eur_rate: rate, deposit_eur_rate_at: '2020-03-20T10:00:00Z',
})

/** March 2020 (Warsaw days) and the 31 days before it. */
const SEEDS: Seed[] = [
  // Every stage, through the old status handed_over, Waiting guide skipped; paid in April, counted in
  // March (cohort). NZD deposit at a frozen 1.8; the NZD offer has no rate and takes the deposit's.
  { name: 'A', row: { created_at: '2020-03-05T10:00:00Z', status: 'completed', trip_country: 'Iceland', trip_length: '1', ...deposit(30_000, 'NZD', 1.8) },
    changes: [['new', 'qualifying'], ['qualifying', 'offer_presented'], ['offer_presented', 'awaiting_payment'], ['awaiting_payment', 'handed_over'], ['handed_over', 'completed']],
    offer: { cents: 150_000, currency: 'nzd' } },
  // Lost from Waiting guide, no facts, no trip length.
  { name: 'B', row: { created_at: '2020-03-06T10:00:00Z', status: 'lost', trip_country: 'New Zealand' },
    changes: [['new', 'qualifying'], ['qualifying', 'waiting_guide'], ['waiting_guide', 'lost']] },
  // No facts, no events, no country.
  { name: 'C', row: { created_at: '2020-03-07T10:00:00Z', status: 'new' } },
  // Facts written by FA-A.21: they win over the columns (Iceland, 1 day).
  { name: 'D', row: { created_at: '2020-03-08T10:00:00Z', status: 'offer_presented', trip_country: 'Iceland', trip_length: '1' },
    changes: [['new', 'qualifying', { location: 'Chile', trip_days: 1 }], ['qualifying', 'waiting_guide'],
      ['waiting_guide', 'offer_presented', { location: 'Norway', trip_days: 3, value_cents: 200_000, value_currency: 'EUR', value_eur_rate: 1 }]] },
  // Paid by hand, no deposit: Awaiting payment (CLAUDE.md rule 7). A USD offer with no rate anywhere.
  { name: 'E', row: { created_at: '2020-03-09T10:00:00Z', status: 'paid', trip_country: 'Iceland', trip_length: '4-7' },
    changes: [['offer_presented', 'awaiting_payment'], ['awaiting_payment', 'paid']],
    offer: { cents: 100_000, currency: 'USD' } },
  // 31 III 23:30 in Warsaw: still March. EUR deposit; the offer total from before the offers table.
  { name: 'F', row: { created_at: '2020-03-31T21:30:00Z', status: 'paid', trip_country: 'Iceland', trip_length: '2-3', offer_total_eur: 500, ...deposit(20_000, 'EUR', 1) },
    changes: [['awaiting_payment', 'paid']] },
  // 1 IV 00:30 in Warsaw: not March.
  { name: 'G', row: { created_at: '2020-03-31T22:30:00Z', status: 'new', trip_country: 'Iceland' } },
  // 1 III 00:30 in Warsaw: March.
  { name: 'H', row: { created_at: '2020-02-29T23:30:00Z', status: 'new', trip_country: 'Chile', trip_length: '1' } },
  // The period before.
  { name: 'P1', row: { created_at: '2020-02-10T10:00:00Z', status: 'new', trip_country: 'Iceland' } },
  { name: 'P2', row: { created_at: '2020-02-11T10:00:00Z', status: 'lost', trip_country: 'Iceland' }, changes: [['qualifying', 'lost']] },
]

let remove: () => Promise<void>

beforeAll(async () => {
  const db = createServiceClient()
  const created = await createTestInquiries(SEEDS.map(s => ({
    row: { angler_name: `FA-A.28 ${s.name}`, ...s.row },
    // The guide's message an offer is read from.
    messages: s.offer == null ? [] : [{ who: 'guide' as const, body: 'Price', at: s.row.created_at as string }],
  })))
  remove = created.remove
  const events = SEEDS.flatMap((s, i) => (s.changes ?? []).map(([from, to, facts], n) => ({
    inquiry_id: created.ids[i], type: 'status.changed', from_status: from, to_status: to,
    actor_kind: 'admin', source: 'app', channel: 'app',
    occurred_at: new Date(Date.parse(s.row.created_at as string) + (n + 1) * 3_600_000).toISOString(),
    payload: { reason: 'FA-A.28 test', ...(facts != null ? { facts } : {}) },
  })))
  const { error } = await db.from('inquiry_events').insert(events)
  if (error != null) throw new Error(error.message)
  const { data: guide } = await db.from('guides').select('id').limit(1).single()
  if (guide == null) throw new Error('no guide in the seed')
  for (const [i, s] of SEEDS.entries()) {
    if (s.offer == null) continue
    const { data: message } = await db.from('messages').select('id').eq('inquiry_id', created.ids[i]).single()
    if (message == null) throw new Error('no message')
    const { error: offerError } = await db.rpc('create_offer_with_options', {
      p_inquiry_id: created.ids[i], p_guide_id: guide.id, p_source_message_id: message.id, p_created_by: ADMIN.id,
      p_options: [{ label: 'Trip', price_cents: s.offer.cents, currency: s.offer.currency }],
    })
    if (offerError != null) throw new Error(offerError.message)
  }
  const form = new FormData()
  form.set('email', ADMIN.email)
  form.set('password', ADMIN.password)
  await expect(signIn({ email: '', errors: {} }, form)).rejects.toThrow('NEXT_REDIRECT')
})
afterAll(async () => { await remove?.() })

describe('Numbers on seeded events: March 2020 vs 30 I – 29 II 2020', () => {
  it('the funnel, with conversions and the change against the period before', async () => {
    const numbers = await readNumbers(MARCH)
    expect(numbers.period).toEqual({ key: 'custom', ...MARCH, previous: { from: '2020-01-30', to: '2020-02-29' } })
    expect(numbers.funnel.map(r => [r.label, r.count, r.previous, r.changePct, r.conversionPct])).toEqual([
      ['New',              7, 2, 250,  null],
      ['Collecting info',  5, 1, 400,  71],
      ['Waiting guide',    5, 0, null, 100],
      ['Offer presented',  4, 0, null, 80],
      ['Awaiting payment', 3, 0, null, 75],
      ['Paid',             2, 0, null, 67],
    ])
  })

  it('the value in EUR cents at the frozen rates; what has no rate is counted apart', async () => {
    const { value } = await readNumbers(MARCH)
    // Offers: A 150 000 NZD / 1.8 + D 2 000 EUR + F 500 EUR (old total); E (USD) has no rate.
    // Deposits: A 30 000 NZD cents / 1.8 + F 200 EUR.
    expect(value).toEqual({ offersEurCents: 83_333 + 200_000 + 50_000, depositsEurCents: 16_667 + 20_000, offersNoRate: 1, depositsNoRate: 0 })
  })

  it('per location: facts first, then the country; Unknown last', async () => {
    const { byLocation } = await readNumbers(MARCH)
    expect(byLocation.map(r => [r.label, ...r.counts, r.offersEurCents, r.depositsEurCents, r.offersNoRate])).toEqual([
      ['Iceland',     3, 3, 3, 3, 3, 2, 133_333, 36_667, 1],
      ['Chile',       1, 0, 0, 0, 0, 0, 0, 0, 0],
      ['New Zealand', 1, 1, 1, 0, 0, 0, 0, 0, 0],
      ['Norway',      1, 1, 1, 1, 0, 0, 200_000, 0, 0],
      ['Unknown',     1, 0, 0, 0, 0, 0, 0, 0, 0],
    ])
  })

  it('per trip length: Day trip, Multi-day, Unknown', async () => {
    const { byLength } = await readNumbers(MARCH)
    expect(byLength.map(r => [r.label, ...r.counts, r.offersEurCents, r.depositsEurCents])).toEqual([
      ['Day trip',  2, 1, 1, 1, 1, 1, 83_333, 16_667],
      ['Multi-day', 3, 3, 3, 3, 2, 1, 250_000, 20_000],
      ['Unknown',   2, 1, 1, 0, 0, 0, 0, 0],
    ])
  })

  it('an empty period is zeros, and lists no location', async () => {
    const numbers = await readNumbers({ from: '2019-06-01', to: '2019-06-30' })
    expect(numbers.funnel.map(r => r.count)).toEqual([0, 0, 0, 0, 0, 0])
    expect(numbers.value).toEqual({ offersEurCents: 0, depositsEurCents: 0, offersNoRate: 0, depositsNoRate: 0 })
    expect(numbers.byLocation).toEqual([])
    expect(numbers.byLength.map(r => r.counts)).toEqual([[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]])
  })

  const screen = async (query: Record<string, string>) => renderToStaticMarkup(await NumbersPage({ searchParams: Promise.resolve(query) }))

  it('the screen shows them', async () => {
    const html = await screen(MARCH)
    expect(html).toContain('1 III 2020 – 31 III 2020')
    expect(html).toContain('30 I 2020 – 29 II 2020')
    expect(html).toContain('<span data-value="offers">3 333 €</span>')
    expect(html).toContain('1 without a frozen rate, not in the sum')
    expect(html).toContain('<span data-value="deposits">367 €</span>')
    // FA-A.32: the funnel table sits in its own tab.
    expect(await screen({ ...MARCH, tab: 'funnel' })).toMatch(/data-stage="paid"><td[^>]*>.*?Paid<\/span><\/td><td[^>]*>2<\/td>/)
  })

  it('a tab has its own address, keeps the period, and an unknown one is the overview (FA-A.32)', async () => {
    const overview = await screen(MARCH)
    const location = await screen({ ...MARCH, tab: 'location' })
    expect(location).toContain('data-table="Per location"')
    expect(location).not.toContain('data-chart="How far they got"')
    expect(overview).toContain('data-chart="How far they got"')
    expect(overview).not.toContain('data-table="Per location"')
    expect(await screen({ ...MARCH, tab: 'xyz' })).toContain('data-chart="How far they got"')
    expect(overview).toContain('href="/numbers?tab=length&amp;from=2020-03-01&amp;to=2020-03-31"')
    expect(overview).toMatch(/<a data-tab="overview" aria-current="page"[^>]*href="\/numbers\?from=2020-03-01&amp;to=2020-03-31"/)
    expect(location).toContain('<input type="hidden" name="tab" value="location"/>')
  })

  it('the charts draw the numbers of the tables (FA-A.32)', async () => {
    const numbers = await readNumbers(MARCH)
    const overview = await screen(MARCH)
    // One bucket per day of March; together they are the funnel's New, and the paid ones its Paid.
    expect(numbers.series.bucket).toBe('day')
    expect(numbers.series.points.reduce((sum, p) => sum + p.counts[0], 0)).toBe(numbers.funnel[0].count)
    expect(overview.match(/ · Paid: 1<\/title>/g)).toHaveLength(2 * numbers.funnel[5].count)   // drawn twice: wide and phone
    // A location's bar is split into parts that add up to its New.
    const iceland = numbers.byLocation.find(r => r.label === 'Iceland')!
    const bar = /data-bar="Iceland">.*?<\/div>/.exec(overview)![0]
    const parts = [...bar.matchAll(/title="(?:No offer yet|Offer presented|Paid): (\d+)"/g)].map(m => Number(m[1]))
    expect(parts.reduce((a, b) => a + b, 0)).toBe(iceland.counts[0])
    // Better is green, worse is orange or red, by the sign of the change.
    const funnel = await screen({ ...MARCH, tab: 'funnel' })
    for (const row of numbers.funnel) {
      const tone = row.changePct == null || row.changePct === 0 ? 'flat' : row.changePct > 0 ? 'up' : row.changePct >= -20 ? 'down' : 'bad'
      expect(funnel).toMatch(new RegExp(`data-change="${row.key}">.*?data-delta="${tone}"`))
    }
  })

  it('All time has nothing to compare with: no change marks, no previous column (FA-A.32)', async () => {
    const html = await screen({ period: 'all_time', tab: 'funnel' })
    expect(html).not.toContain('data-delta')
    expect(html).not.toContain('Change by phase')
    expect(html).toContain('data-table="funnel"')
  })
})
