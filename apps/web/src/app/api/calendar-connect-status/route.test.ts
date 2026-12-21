/** The route the new panel asks before it issues a calendar link (FA-A.16). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomBytes } from 'node:crypto'
import { env } from '@fa/db/env'
import { calendarStatusResponseSchema } from '@fa/db/shared/guides/calendar-status'
import { GET } from './route'

const SECRET = 'test-secret-for-the-calendar-status-0001'
const KEY = randomBytes(32).toString('base64')
const before = process.env.CALENDAR_LINK_KEY

beforeEach(() => { env.PANEL_SITE_SECRET = SECRET })
afterEach(() => { process.env.CALENDAR_LINK_KEY = before })

const call = (authorization: string | null = `Bearer ${SECRET}`) =>
  GET(new Request('http://localhost/api/calendar-connect-status', { headers: authorization == null ? {} : { authorization } }))

it('with a usable key: available', async () => {
  process.env.CALENDAR_LINK_KEY = KEY
  const r = call()
  expect(r.status).toBe(200)
  expect(r.headers.get('cache-control')).toBe('private, no-store')
  expect(calendarStatusResponseSchema.parse(await r.json())).toEqual({ available: true })
})

it.each([['missing', ''], ['malformed', 'not-a-key']])('with the key %s: not available, and the answer says no more', async (_name, raw) => {
  process.env.CALENDAR_LINK_KEY = raw
  const r = call()
  expect(r.status).toBe(200)
  expect(await r.json()).toEqual({ available: false })
})

describe('RED: not from the panel → 401, nothing said about the calendar', () => {
  it.each<[string, string | null]>([
    ['no signature', null], ['a wrong one', `Bearer ${SECRET}x`], ['the secret without Bearer', SECRET],
  ])('%s', async (_name, authorization) => {
    process.env.CALENDAR_LINK_KEY = KEY
    const r = call(authorization)
    expect(r.status).toBe(401)
    expect(await r.json()).toEqual({ error: 'Unauthorized' })
  })

  it('the site has no secret', async () => {
    env.PANEL_SITE_SECRET = undefined
    expect(call().status).toBe(401)
  })
})
