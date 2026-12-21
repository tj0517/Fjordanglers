/**
 * FA-A.27 — a guide request may say 'app' (migration 20261221120000_fa_a27_guide_request_app_channel.sql).
 * Straight to the local Postgres with psql (the setup file refuses any other database); every case is one
 * transaction that is rolled back.
 */
import { describe, expect, it } from 'vitest'
import { localPsql } from './testing/guide-facts'

const INQUIRY = 'a2700000-0000-4000-8000-000000000001'
const GUIDE = 'a2700000-0000-4000-8000-000000000002'
const ADMIN = 'a2700000-0000-4000-8000-000000000003'
const run = (statements: string) => localPsql(`begin; ${statements} rollback;`)
const last = (out: string) => out.split('\n').at(-1)

const SETUP = `
  insert into public.inquiries (id, angler_name, angler_email, status)
    values ('${INQUIRY}', 'FA-A.27 test', 'fa-a27@example.test', 'new');
  insert into public.guides (id, full_name, country, languages, fish_expertise)
    values ('${GUIDE}', 'Josh Test', 'Iceland', '{}', '{}');`
const INSERT = (channel: string) => `
  insert into public.guide_requests (inquiry_id, guide_id, token_hash, token_expires_at, channel, sent_at, created_by)
    values ('${INQUIRY}', '${GUIDE}', md5(random()::text) || md5(random()::text), now() + interval '7 days', '${channel}', now(), '${ADMIN}')
    returning id`
const CREATE = (channel: string) =>
  `select request_id from public.create_guide_request('${INQUIRY}', '${GUIDE}', '${channel}', md5(random()::text) || md5(random()::text), '${ADMIN}');`

describe('guide request channel app', () => {
  it('a request may be sent through the app', () => {
    const r = run(`${SETUP} ${INSERT('app')}; select 'ok';`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('ok')
  })

  it('RED: a channel nobody added is still refused', () => {
    const r = run(`${SETUP} ${INSERT('sms')};`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain('guide_requests_channel_check')
  })

  it('create_guide_request with app writes the row and a guide.request_sent event on channel app', () => {
    const r = run(`${SETUP} ${CREATE('app')}
      select (select count(*) from public.guide_requests where inquiry_id = '${INQUIRY}' and channel = 'app')
        || ' ' || (select count(*) from public.inquiry_events where inquiry_id = '${INQUIRY}'
                     and type = 'guide.request_sent' and channel = 'app' and actor_kind = 'admin' and actor_id = '${ADMIN}');`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('1 1')
  })

  it('RED: the FA-M.06 reminder still refuses a request that did not go out on WhatsApp', () => {
    const r = run(`${SETUP}
      with c as (${CREATE('app').replace(/;$/, '')})
      select outcome from c, public.record_guide_request_reminder(c.request_id, '${ADMIN}');`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('wrong_channel')
  })
})
