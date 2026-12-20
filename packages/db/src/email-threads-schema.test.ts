/**
 * FA-7.19 — what the database itself holds about mail threads (migration
 * 20261220120100_fa_7_19_email_threads.sql), whoever writes. Straight to the local Postgres with psql
 * (the setup file refuses any other database); every case is one transaction that is rolled back.
 */
import { describe, expect, it } from 'vitest'
import { localPsql } from './testing/guide-facts'

const ID = '71900000-0000-4000-8000-000000000001'
const run = (statements: string) => localPsql(`begin; ${statements} rollback;`)
const last = (out: string) => out.split('\n').at(-1)

/** An open inquiry from an hour ago whose summary was read half an hour ago: nothing waits for the AI. */
const INQUIRY = `
  insert into public.inquiries (id, angler_name, angler_email, status, created_at)
    values ('${ID}', 'FA-7.19 test', 'fa-7-19@example.test', 'new', now() - interval '1 hour');
  insert into public.inquiry_ai_summaries (inquiry_id, headline, details, written_at, read_at)
    values ('${ID}', 'test', '{"agreed": [], "missing": [], "next_step": null}', now() - interval '30 minutes', now() - interval '30 minutes');`

const message = (columns: string, values: string) => `
  insert into public.messages (inquiry_id, channel, body, occurred_at, created_at, ${columns})
    values ('${ID}', 'email', 'test', now() - interval '10 minutes', now() - interval '10 minutes', ${values});`

const DUE = `select public.inquiry_ai_is_due('${ID}');`

describe('the header values of an e-mail', () => {
  it('a Message-ID, an In-Reply-To and the References of a mail are kept', () => {
    const r = run(`${INQUIRY}${message(
      `direction, counterpart, status, email_message_id, email_in_reply_to, email_references`,
      `'inbound', 'angler', 'received', '<b@mail.example>', '<a@eu-west-1.amazonses.com>', array['<root@mail.example>', '<a@eu-west-1.amazonses.com>']`)}
      select email_message_id || ' ' || email_in_reply_to || ' ' || array_to_string(email_references, ' ') from public.messages where inquiry_id = '${ID}';`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('<b@mail.example> <a@eu-west-1.amazonses.com> <root@mail.example> <a@eu-west-1.amazonses.com>')
  })

  it.each([
    ['a second header smuggled in after a line break', String.raw`E'<a@mail.example>\r\nBcc: someone@example.test'`],
    ['no angle brackets', `'a@mail.example'`],
    ['two ids in one value', `'<a@mail.example> <b@mail.example>'`],
  ])('RED: a Message-ID with %s is refused', (_what, value) => {
    const asId = run(`${INQUIRY}${message(`direction, counterpart, status, email_message_id`, `'inbound', 'angler', 'received', ${value}`)}`)
    expect(asId.ok).toBe(false)
    expect(asId.err).toContain('messages_email_message_id_shape')

    const asParent = run(`${INQUIRY}${message(`direction, counterpart, status, email_in_reply_to`, `'inbound', 'angler', 'received', ${value}`)}`)
    expect(asParent.ok).toBe(false)
    expect(asParent.err).toContain('messages_email_in_reply_to_shape')
  })
})

describe('an automatic mail', () => {
  it('is an outbound mail nobody drafted', () => {
    const r = run(`${INQUIRY}${message(`direction, counterpart, status, automatic`, `'outbound', 'angler', 'sent', true`)}
      select count(*) from public.messages where inquiry_id = '${ID}' and automatic;`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('1')
  })

  it.each([
    ['a mail from the client', `direction, counterpart, status, automatic`, `'inbound', 'angler', 'received', true`],
    ['a reply a person wrote', `direction, counterpart, status, drafted_by, automatic`, `'outbound', 'angler', 'sent', 'admin', true`],
    ['a reply the agent wrote', `direction, counterpart, status, drafted_by, automatic`, `'outbound', 'angler', 'sent', 'agent', true`],
  ])('RED: %s cannot be marked automatic', (_what, columns, values) => {
    const r = run(`${INQUIRY}${message(columns, values)}`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain('messages_automatic_is_system_mail')
  })

  it('is nothing new for the AI to read — a message from the client is', () => {
    const quiet = run(`${INQUIRY}${DUE}`)
    expect(quiet.err).toBe('')
    expect(last(quiet.out)).toBe('f')

    const automatic = run(`${INQUIRY}${message(`direction, counterpart, status, automatic`, `'outbound', 'angler', 'sent', true`)}${DUE}`)
    expect(automatic.err).toBe('')
    expect(last(automatic.out)).toBe('f')

    const fromClient = run(`${INQUIRY}${message(`direction, counterpart, status`, `'inbound', 'angler', 'received'`)}${DUE}`)
    expect(fromClient.err).toBe('')
    expect(last(fromClient.out)).toBe('t')
  })

  it('RED: the same mail not marked automatic would wake the AI', () => {
    const r = run(`${INQUIRY}${message(`direction, counterpart, status`, `'outbound', 'angler', 'sent'`)}${DUE}`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('t')
  })
})

describe('the subject of the mail thread', () => {
  it('is kept on the inquiry', () => {
    const r = run(`${INQUIRY} update public.inquiries set email_thread_subject = 'Iceland: your inquiry is with us' where id = '${ID}' returning email_thread_subject;`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('Iceland: your inquiry is with us')
  })

  it('RED: a subject with a line break, or an empty one, is refused', () => {
    const broken = run(`${INQUIRY} update public.inquiries set email_thread_subject = E'Hello\\nBcc: someone@example.test' where id = '${ID}';`)
    expect(broken.ok).toBe(false)
    expect(broken.err).toContain('inquiries_email_thread_subject_one_line')

    const empty = run(`${INQUIRY} update public.inquiries set email_thread_subject = '' where id = '${ID}';`)
    expect(empty.ok).toBe(false)
    expect(empty.err).toContain('inquiries_email_thread_subject_one_line')
  })
})
