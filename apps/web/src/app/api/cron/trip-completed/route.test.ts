import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// Unit test of the door: the database is never reached.
vi.mock('@/lib/env', () => ({ env: { CRON_SECRET: 'cron-secret' } }))
vi.mock('@fa/db/server', () => ({ createServiceClient: () => ({}) }))
const complete = vi.hoisted(() => vi.fn(async () => ({ due: 2, completed: 2, skipped: 0 })))
vi.mock('@fa/core/inquiries/care-write', () => ({ completeFinishedTrips: complete }))
const sweep = vi.hoisted(() => vi.fn(async () => ({ deleted: 1, files: 0 })))
vi.mock('@fa/core/inquiries/delete-inquiry', () => ({ sweepDeletedFiles: sweep }))

import { GET } from './route'

const req = (url: string, headers: Record<string, string> = {}) => new NextRequest(url, { headers })
const URL = 'http://localhost/api/cron/trip-completed'

beforeEach(() => { complete.mockClear(); sweep.mockClear() })

describe('GET /api/cron/trip-completed', () => {
  it.each<[string, NextRequest]>([
    ['no Authorization header', req(URL)],
    ['a wrong secret', req(URL, { authorization: 'Bearer wrong' })],
    ['the secret without Bearer', req(URL, { authorization: 'cron-secret' })],
    ['the secret in a query parameter', req(`${URL}?secret=cron-secret&authorization=Bearer%20cron-secret`)],
  ])('RED: %s → 401 and nothing runs', async (_case, request) => {
    const res = await GET(request)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Unauthorized' })
    expect(complete).not.toHaveBeenCalled()
    expect(sweep).not.toHaveBeenCalled()
  })

  it('with the secret it completes the finished trips and answers with counts only', async () => {
    const res = await GET(req(URL, { authorization: 'Bearer cron-secret' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ due: 2, completed: 2, skipped: 0 })
    expect(complete).toHaveBeenCalledTimes(1)
  })

  it('removes files deleted inquiries left behind; a failure there does not fail the trips (FA-A.38)', async () => {
    sweep.mockRejectedValueOnce(new Error('storage is down'))
    const res = await GET(req(URL, { authorization: 'Bearer cron-secret' }))
    expect(res.status).toBe(200)
    expect(sweep).toHaveBeenCalledTimes(1)
  })
})
