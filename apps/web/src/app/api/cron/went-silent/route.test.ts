import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// Unit test of the door: Supabase is never reached, the core call is a spy.
const env = vi.hoisted(() => ({ CRON_SECRET: 'cron-secret' as string | undefined }))
vi.mock('@/lib/env', () => ({ env }))
vi.mock('@/lib/core-deps', () => ({ funnelDeps: { funnel: true } }))
vi.mock('@fa/db/server', () => ({ createServiceClient: () => ({ service: true }) }))
const moveSilentInquiries = vi.hoisted(() => vi.fn())
vi.mock('@fa/core/inquiries/went-silent', () => ({ moveSilentInquiries }))

import { GET } from './route'

const req = (authorization?: string) =>
  new NextRequest('http://localhost/api/cron/went-silent', authorization == null ? {} : { headers: { authorization } })

beforeEach(() => {
  env.CRON_SECRET = 'cron-secret'
  moveSilentInquiries.mockReset()
  moveSilentInquiries.mockResolvedValue({ due: 2, moved: 1, skipped: 1, failed: 0 })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('RED: no way in without the secret, and nothing is moved', () => {
  it.each([
    ['no Authorization header', undefined],
    ['a wrong secret', 'Bearer wrong-secret'],
    ['the secret without Bearer', 'cron-secret'],
  ])('%s → 401', async (_name, authorization) => {
    const res = await GET(req(authorization))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Unauthorized' })
    expect(moveSilentInquiries).not.toHaveBeenCalled()
  })

  it.each([undefined, ''])('CRON_SECRET unset (%j) → 401, even for "Bearer " and "Bearer undefined"', async (secret) => {
    env.CRON_SECRET = secret
    for (const authorization of ['Bearer ', 'Bearer undefined', undefined]) {
      expect((await GET(req(authorization))).status).toBe(401)
    }
    expect(moveSilentInquiries).not.toHaveBeenCalled()
  })
})

describe('with the secret', () => {
  it('moves through @fa/core with the service client, and answers with counts only', async () => {
    const res = await GET(req('Bearer cron-secret'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ due: 2, moved: 1, skipped: 1, failed: 0 })
    expect(moveSilentInquiries).toHaveBeenCalledExactlyOnceWith({ service: true }, { funnel: { funnel: true } })
  })

  it('an inquiry that could not be moved makes the run fail (500), so Vercel shows it', async () => {
    moveSilentInquiries.mockResolvedValue({ due: 1, moved: 0, skipped: 0, failed: 1 })
    expect((await GET(req('Bearer cron-secret'))).status).toBe(500)
  })

  it('a failed read is a 500 without its message', async () => {
    moveSilentInquiries.mockRejectedValue(new Error('connection refused at 10.0.0.1'))
    const res = await GET(req('Bearer cron-secret'))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'went silent failed' })
  })
})
