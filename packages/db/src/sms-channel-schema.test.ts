/**
 * FA-A.24 — what the database holds about SMS (migration 20261221100000_fa_a24_sms_channel.sql), whoever
 * writes. Straight to the local Postgres with psql (the setup file refuses any other database); every
 * case is one transaction that is rolled back.
 */
import { describe, expect, it } from 'vitest'
import { localPsql } from './testing/guide-facts'

const ID = 'a2400000-0000-4000-8000-000000000001'
const SID = 'SM' + '0123456789abcdef'.repeat(2)
const run = (statements: string) => localPsql(`begin; ${statements} rollback;`)
const last = (out: string) => out.split('\n').at(-1)

const INQUIRY = `
  insert into public.inquiries (id, angler_name, angler_email, angler_phone, status)
    values ('${ID}', 'FA-A.24 test', 'fa-a24@example.test', '+15550100001', 'new');`
const RECORD = (sid = SID) => `select public.record_inbound_sms('${ID}', 'angler', 'hello by text', '${sid}');`
const COUNTS = `select (select count(*) from public.messages where inquiry_id = '${ID}' and channel = 'sms')
  || ' ' || (select count(*) from public.inquiry_events where inquiry_id = '${ID}' and type = 'message.received' and channel = 'sms');`

describe('sms as a channel', () => {
  it('a message and an event may say sms; an unmatched SMS may too', () => {
    const r = run(`${INQUIRY}
      insert into public.messages (inquiry_id, channel, direction, counterpart, body, status)
        values ('${ID}', 'sms', 'outbound', 'angler', 'test', 'sent');
      insert into public.inquiry_events (inquiry_id, type, actor_kind, source, channel)
        values ('${ID}', 'message.sent', 'admin', 'app', 'sms');
      insert into public.unmatched_messages (source, from_identifier, content, raw_payload)
        values ('sms', '+1555…01', 'test', '{"message_sid": "${SID}"}');
      select 'ok';`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('ok')
  })

  it('RED: a channel nobody added is still refused', () => {
    const r = run(`${INQUIRY}
      insert into public.messages (inquiry_id, channel, direction, counterpart, body, status)
        values ('${ID}', 'telegram', 'outbound', 'angler', 'test', 'sent');`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain('messages_channel_check')
  })

  it('RED: the same Twilio message id is kept once in the unmatched list', () => {
    const row = `insert into public.unmatched_messages (source, from_identifier, content, raw_payload)
      values ('sms', '+1555…01', 'test', '{"message_sid": "${SID}"}');`
    const r = run(`${row}${row}`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain('unmatched_messages_sms_sid_key')
  })
})

describe('record_inbound_sms', () => {
  it('stores the message, its event and the last contact together', () => {
    const r = run(`${INQUIRY}${RECORD()}${COUNTS}
      select last_contact_at is not null from public.inquiries where id = '${ID}';`)
    expect(r.err).toBe('')
    const lines = r.out.split('\n')
    expect(lines.at(-2)).toBe('1 1')
    expect(lines.at(-1)).toBe('t')
  })

  it('RED: the same Twilio message id twice → one message, one event, null the second time', () => {
    const r = run(`${INQUIRY}${RECORD()} select coalesce(${RECORD().replace('select ', '').replace(';', '')}::text, 'null');${COUNTS}`)
    expect(r.err).toBe('')
    const lines = r.out.split('\n')
    expect(lines.at(-2)).toBe('null')
    expect(lines.at(-1)).toBe('1 1')
  })

  it('RED: anything that is not a Twilio message id is refused, nothing stored', () => {
    const r = run(`${INQUIRY}${RECORD('not-a-sid')}`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain('not a Twilio message id')
  })

  it.each(['anon', 'authenticated'])('RED: role %s may not call it', role => {
    const r = run(`${INQUIRY} set local role ${role}; ${RECORD()}`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain('permission denied for function record_inbound_sms')
  })
})
