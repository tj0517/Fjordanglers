import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// Unit test of the door: Supabase is never reached, the core call is a spy.
const env = vi.hoisted(() => ({ CRON_SECRET: 'cron-secret' as string | undefined }))
vi.mock('@/lib/env', () => ({ env }))
vi.mock('@fa/db/server', () => ({ createServiceClient: () => ({ service: true }) }))
const returnDuePostponed = vi.hoisted(() => vi.fn())
vi.mock('@fa/core/inquiries/postponed-return', () => ({ returnDuePostponed }))

import { GET } from './route'

const req = (authorization?: string) =>
  new NextRequest('http://localhost/api/cron/postponed-return', authorization == null ? {} : { headers: { authorization } })

beforeEach(() => {
  env.CRON_SECRET = 'cron-secret'
  returnDuePostponed.mockReset()
  returnDuePostponed.mockResolvedValue({ due: 2, returned: 2, skipped: 0, failed: 0 })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('RED: no way in without the secret, and nothing is changed', () => {
  it.each([
    ['no Authorization header', undefined],
    ['a wrong secret', 'Bearer wrong-secret'],
    ['the secret without Bearer', 'cron-secret'],
  ])('%s → 401', async (_name, authorization) => {
    const res = await GET(req(authorization))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Unauthorized' })
    expect(returnDuePostponed).not.toHaveBeenCalled()
  })

  it.each([undefined, ''])('CRON_SECRET unset (%j) → 401, even for "Bearer " and "Bearer undefined"', async (secret) => {
    env.CRON_SECRET = secret
    for (const authorization of ['Bearer ', 'Bearer undefined', undefined]) {
      expect((await GET(req(authorization))).status).toBe(401)
    }
    expect(returnDuePostponed).not.toHaveBeenCalled()
  })
})

describe('with the secret', () => {
  it('returns what is due through @fa/core with the service client, and answers with counts only', async () => {
    const res = await GET(req('Bearer cron-secret'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ due: 2, returned: 2, skipped: 0, failed: 0 })
    expect(returnDuePostponed).toHaveBeenCalledTimes(1)
    expect(returnDuePostponed).toHaveBeenCalledWith({ service: true })
  })

  it('an inquiry that could not be moved makes the run fail (500), so Vercel shows it', async () => {
    returnDuePostponed.mockResolvedValue({ due: 1, returned: 0, skipped: 0, failed: 1 })
    expect((await GET(req('Bearer cron-secret'))).status).toBe(500)
  })

  it('a failed read is a 500 without its message', async () => {
    returnDuePostponed.mockRejectedValue(new Error('connection refused at 10.0.0.1'))
    const res = await GET(req('Bearer cron-secret'))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'postponed return failed' })
  })
})
