import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// Unit test of the door: the database, Stripe and the rates are never reached.
vi.mock('@/lib/env', () => ({ env: { CRON_SECRET: 'cron-secret' } }))
vi.mock('@fa/db/server', () => ({ createServiceClient: () => ({}) }))
vi.mock('@/lib/core-deps', () => ({ stripe: {} }))
const run = vi.hoisted(() => vi.fn(async () => ({ rates: 1, paymentFees: 2, payoutFees: 0, refunds: 0, failed: 0 })))
vi.mock('@fa/core/money/daily', () => ({ runDailyMoney: run }))

import { GET } from './route'

const URL = 'http://localhost/api/cron/daily-money'
const req = (authorization?: string) => new NextRequest(URL, { headers: authorization == null ? {} : { authorization } })

beforeEach(() => { run.mockClear() })

describe('GET /api/cron/daily-money', () => {
  it.each([[undefined], ['Bearer wrong'], ['cron-secret']])('RED: authorization %s → 401 and nothing runs', async authorization => {
    expect((await GET(req(authorization))).status).toBe(401)
    expect(run).not.toHaveBeenCalled()
  })

  it('answers with counts; a part that failed is a 500', async () => {
    const res = await GET(req('Bearer cron-secret'))
    expect([res.status, await res.json()]).toEqual([200, { rates: 1, paymentFees: 2, payoutFees: 0, refunds: 0, failed: 0 }])
    run.mockResolvedValueOnce({ rates: 0, paymentFees: 0, payoutFees: 0, refunds: 0, failed: 1 })
    expect((await GET(req('Bearer cron-secret'))).status).toBe(500)
  })
})
