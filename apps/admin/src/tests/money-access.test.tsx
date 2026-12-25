/**
 * Money is the owner's (FA-A.40), against the real local Auth and database: staff cannot open Week,
 * Finances or Ads, call what reads them, or call any action; the same person does see a refund on the
 * client's card. Fakes: Next's request scope only.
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
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/week', useRouter: () => ({ refresh: () => {}, push: () => {} }),
}))
vi.mock('@fa/db/server', async (original) => {
  const real = await original<typeof import('@fa/db/server')>()
  return { ...real, createServiceClient: vi.fn(real.createServiceClient) }
})

import { readAdsScreen, readFinances, readWeek } from '@fa/core/money/read'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { signIn } from '@/actions/auth'
import * as actions from '@/actions/money'
import AdsPage from '@/app/(panel)/ads/page'
import FinancesPage from '@/app/(panel)/finances/page'
import InquiryPage from '@/app/(panel)/inquiries/[id]/page'
import WeekPage from '@/app/(panel)/week/page'

const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026' }
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
/** A year no one else's test uses, so goals can be set and compared. */
const YEAR = 2099

const db = createServiceClient()
const name = `Money Test ${randomUUID().slice(0, 8)}`
let inquiry: string
let remove: () => Promise<void>

beforeAll(async () => {
  const made = await createTestInquiries([{ row: {
    angler_name: name, status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-11-10T10:00:00Z',
    deposit_amount_cents: 43210, deposit_currency: 'EUR', deposit_eur_rate: 1, deposit_eur_rate_at: '2026-11-08T10:00:00Z',
  } }])
  inquiry = made.ids[0]
  remove = made.remove
})
afterAll(async () => {
  await remove()
  await db.from('fixed_costs').delete().like('name', `${name}%`)
  await db.from('manual_cost_entries').delete().like('name', `${name}%`)
  await db.from('ad_campaign_countries').delete().eq('campaign_name', name)
})
beforeEach(() => { jar.clear(); vi.clearAllMocks() })

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
  vi.clearAllMocks()
}
const NO_QUERY = { searchParams: Promise.resolve({ period: 'all_time' }) }
const PAGES = { Week: () => WeekPage(NO_QUERY), Finances: () => FinancesPage({}), Ads: () => AdsPage(NO_QUERY) }
const cardFor = async () => renderToStaticMarkup(await InquiryPage({ params: Promise.resolve({ id: inquiry }), searchParams: Promise.resolve({ tab: 'history' }) }))

const CALLS: Record<keyof typeof actions, () => unknown> = {
  saveGoals:         () => ({ year: YEAR, earned: '1000', bookingsPerMonth: 5, adsMaxPercent: 10 }),
  addFixedFee:       () => ({ name, amount: '10', firstMonth: '2026-11' }),
  changeFixedFee:    () => ({ id: randomUUID(), amount: '10' }),
  switchOffFixedFee: () => ({ id: randomUUID(), lastMonth: '2026-11' }),
  addOneOffCost:     () => ({ name, amount: '10', day: '2026-11-10' }),
  removeOneOffCost:  () => ({ id: randomUUID() }),
  setCampaignCountry: () => ({ campaign: name, country: 'Iceland' }),
  markRefund:        () => ({ inquiryId: inquiry, amount: '10', refundedOn: '2026-11-10' }),
  takeBackRefund:    () => ({ inquiryId: inquiry, refundId: randomUUID() }),
}
const actionNames = Object.keys(CALLS) as (keyof typeof actions)[]

describe.each([['staff', STAFF, 'admin role required'], ['an angler', ANGLER, 'admin role required'], ['no session', null, 'Not authenticated']] as const)('RED: %s', (who, account, refusal) => {
  beforeEach(async () => { if (account != null) await signInAs(account) })

  it('opens none of the three screens by address, and nothing is read', async () => {
    for (const open of Object.values(PAGES)) {
      const html = renderToStaticMarkup(await open())
      expect(html).not.toMatch(/€|432/)
      if (who === 'staff') expect(html).toContain('No access')
      else expect(html).toBe('')
    }
    expect(createServiceClient).not.toHaveBeenCalled()
  })

  it('what the screens read refuses the call itself', async () => {
    for (const read of [readWeek, readFinances, () => readAdsScreen({})]) await expect(read()).rejects.toThrow(refusal)
    expect(createServiceClient).not.toHaveBeenCalled()
  })

  it('every action is refused before anything is read or written', async () => {
    for (const action of actionNames) await expect(actions[action](CALLS[action]()), action).rejects.toThrow(refusal)
    expect(createServiceClient).not.toHaveBeenCalled()
  })
})

describe('admin@seed.test (the owner)', () => {
  beforeEach(() => signInAs(ADMIN))

  it('opens the three screens', async () => {
    const html = await Promise.all(Object.values(PAGES).map(async open => renderToStaticMarkup(await open())))
    expect(html[0]).toContain('Ads vs earnings')
    expect(html[1]).toContain(name)
    expect(html[2]).toContain('Not assigned')
  })

  it.each<[string, keyof typeof actions, unknown]>([
    ['a year that is not a year',        'saveGoals', { year: 20, earned: '1', bookingsPerMonth: null, adsMaxPercent: null }],
    ['more than 100%',                   'saveGoals', { year: YEAR, earned: '1', bookingsPerMonth: null, adsMaxPercent: 101 }],
    ['half a booking',                   'saveGoals', { year: YEAR, earned: '1', bookingsPerMonth: 1.5, adsMaxPercent: null }],
    ['an amount that is a word',         'addFixedFee', { name, amount: 'ten', firstMonth: '2026-11' }],
    ['a negative amount',                'addOneOffCost', { name, amount: '-5', day: '2026-11-10' }],
    ['a thirteenth month',               'addFixedFee', { name, amount: '10', firstMonth: '2026-13' }],
    ['a day that does not exist',        'addOneOffCost', { name, amount: '10', day: '2026-02-30' }],
    ['a day in the future',              'addOneOffCost', { name, amount: '10', day: '2099-01-01' }],
    ['an unknown country',               'setCampaignCountry', { campaign: name, country: 'Atlantis' }],
    ['an id that is not one',            'removeOneOffCost', { id: "x' or 1=1" }],
    ['a field nobody asked for',         'removeOneOffCost', { id: randomUUID(), table: 'inquiries' }],
    ['a refund larger than the deposit', 'markRefund', { inquiryId: '', amount: '432.11', refundedOn: '2026-11-10' }],
    ['a refund before the payment',      'markRefund', { inquiryId: '', amount: '1', refundedOn: '2026-11-09' }],
    ['nothing at all',                   'saveGoals', undefined],
  ])('RED: %s is refused with a message, and nothing is saved', async (_what, action, input) => {
    const value = action === 'markRefund' ? { ...(input as object), inquiryId: inquiry } : input
    const result = await actions[action](value)
    expect(result).toMatchObject({ ok: false, reason: 'refused', message: expect.stringMatching(/\w/) })
    const [goals, fixed, oneOff, refunds] = await Promise.all([
      db.from('yearly_goals').select('year').eq('year', YEAR), db.from('fixed_costs').select('id').eq('name', name),
      db.from('manual_cost_entries').select('id').eq('name', name), db.from('deposit_refunds').select('id').eq('inquiry_id', inquiry),
    ])
    expect([goals, fixed, oneOff, refunds].map(r => r.data)).toEqual([[], [], [], []])
  })

  it('costs and the country of a campaign: saved, changed, switched off, removed', async () => {
    expect(await actions.addFixedFee({ name: `${name} fee`, amount: '123.45', firstMonth: '2026-09' })).toEqual({ ok: true })
    const { data: fee } = await db.from('fixed_costs').select('id, amount_cents, first_month').eq('name', `${name} fee`).single()
    expect(fee).toMatchObject({ amount_cents: 12345, first_month: '2026-09-01' })
    expect(await actions.switchOffFixedFee({ id: fee!.id, lastMonth: '2026-10' })).toEqual({ ok: true })
    expect(await actions.switchOffFixedFee({ id: fee!.id, lastMonth: '2026-10' })).toMatchObject({ ok: false, reason: 'stale' })
    expect(await actions.changeFixedFee({ id: fee!.id, amount: '1' })).toMatchObject({ ok: false, reason: 'stale' })

    expect(await actions.addOneOffCost({ name: `${name} cost`, amount: '50', day: '2026-11-10' })).toEqual({ ok: true })
    const { data: cost } = await db.from('manual_cost_entries').select('id, month, spent_on').eq('name', `${name} cost`).single()
    expect(cost).toMatchObject({ month: '2026-11', spent_on: '2026-11-10' })
    expect(await actions.removeOneOffCost({ id: cost!.id })).toEqual({ ok: true })
    expect(await actions.removeOneOffCost({ id: cost!.id })).toMatchObject({ ok: false, reason: 'stale' })

    const country = async () => (await db.from('ad_campaign_countries').select('country').eq('campaign_name', name).maybeSingle()).data?.country
    for (const picked of ['Iceland', 'Patagonia', null]) {
      expect(await actions.setCampaignCountry({ campaign: name, country: picked })).toEqual({ ok: true })
      expect(await country()).toBe(picked ?? undefined)
    }
  })
})

describe('a refund on the client’s card', () => {
  it('marked by the owner; staff see its amount and date, and no way to mark or take back', async () => {
    await signInAs(ADMIN)
    expect(await cardFor()).toContain('Mark a refund')
    expect(await actions.markRefund({ inquiryId: inquiry, amount: '100', refundedOn: '2026-11-12' })).toEqual({ ok: true })
    const owner = await cardFor()
    expect(owner).toContain('Take back')

    jar.clear()
    await signInAs(STAFF)
    const staff = await cardFor()
    expect(staff).toMatch(/Refund [^<]*100[^<]*<\/span>[^<]*12 Nov/)
    expect(staff).not.toContain('Mark a refund')
    expect(staff).not.toContain('Take back')

    const { data: refund } = await db.from('deposit_refunds').select('id').eq('inquiry_id', inquiry).single()
    await expect(actions.takeBackRefund({ inquiryId: inquiry, refundId: refund!.id })).rejects.toThrow('admin role required')
    jar.clear()
    await signInAs(ADMIN)
    expect(await actions.takeBackRefund({ inquiryId: inquiry, refundId: refund!.id })).toEqual({ ok: true })
    expect(await actions.takeBackRefund({ inquiryId: inquiry, refundId: refund!.id })).toMatchObject({ ok: false, reason: 'stale' })
    expect(await cardFor()).not.toContain('Take back<')
  })
})
