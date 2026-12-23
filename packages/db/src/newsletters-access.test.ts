/**
 * FA-7.22 — the table `newsletters`, its guard, its audit line and the bucket `newsletter-images`
 * (migration 20261223160000_fa_7_22_newsletters.sql).
 *
 * Who reads and writes is checked through PostgREST and the storage API with the keys a browser
 * holds. What the database itself refuses is checked with psql as the table's owner, one rolled-back
 * transaction per case: what the owner cannot do, the server cannot do either.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createServiceClient } from './server'
import { createAnonTestClient } from './testing/anon-client'
import { storageUp } from './testing/archive-storage'
import { localPsql } from './testing/guide-facts'
import { createRoleTestUser, type RoleTestUser } from './testing/role-user'
import { seedSessionClient } from './testing/seed-session'

const ID = '7a220000-0000-4000-8000-000000000001'
const DENIED = { code: '42501', message: 'permission denied for table newsletters' }
const UNSUB = '{{{RESEND_UNSUBSCRIBE_URL}}}'
const HTML = `<a href="${UNSUB}">Unsubscribe</a>`
const TEXT = `Unsubscribe: ${UNSUB}`

const DRAFT = `insert into public.newsletters (id, subject, inbox_text, content) values ('${ID}', 'May', 'Big browns', '{"blocks": []}');`
const TESTED = `update public.newsletters set html = '${HTML}', body_text = '${TEXT}', tested_at = now(), tested_hash = public.newsletter_content_hash(subject, inbox_text, '${HTML}', '${TEXT}') where id = '${ID}';`
const to = (set: string) => `update public.newsletters set ${set} where id = '${ID}';`
const SCHEDULED = `${DRAFT} ${TESTED} ${to(`status = 'scheduled', scheduled_at = now() + interval '1 day'`)}`
const SENDING = `${DRAFT} ${TESTED} ${to(`status = 'sending', sending_at = now()`)}`
const REQUESTED = `${SENDING} ${to('campaign_requested_at = now()')}`
const SENT = `${REQUESTED} ${to(`status = 'sent', sent_at = now(), recipient_count = 4, resend_broadcast_id = 'fa-7-22-test'`)}`
const FAILED = `${SENDING} ${to(`status = 'failed', failure = 'The list could not be copied.'`)}`

const run = (statements: string) => localPsql(`begin; ${statements} rollback;`)
const last = (out: string) => out.split('\n').at(-1)
const status = `select status from public.newsletters where id = '${ID}';`
const ok = (statements: string) => {
  const r = run(`${statements} ${status}`)
  expect(r.err).toBe('')
  return last(r.out)
}
const refused = (statements: string) => run(statements).err

describe('the way of a newsletter', () => {
  it('the control: draft, tested, scheduled, cancelled; draft, sending, sent; and a send that stopped before Resend', () => {
    expect(ok(DRAFT)).toBe('draft')
    expect(ok(SCHEDULED)).toBe('scheduled')
    expect(ok(`${SCHEDULED} ${to(`status = 'draft', scheduled_at = null`)}`)).toBe('draft')
    expect(ok(`${SCHEDULED} ${to(`status = 'sending', sending_at = now()`)}`)).toBe('sending')
    expect(ok(SENT)).toBe('sent')
    expect(ok(FAILED)).toBe('failed')
    expect(ok(`${FAILED} ${to(`status = 'draft', sending_at = null, failure = null`)}`)).toBe('draft')
    expect(ok(`${REQUESTED} ${to(`status = 'failed', failure = 'No clear answer from Resend.'`)}`)).toBe('failed')
  })

  it.each([
    ['subject', `subject = 'Changed'`], ['inbox text', `inbox_text = 'Changed'`], ['content', `content = '{"blocks": [1]}'`],
    ['signature', `signature = 'tymon'`], ['html', `html = html || ' '`], ['text', `body_text = body_text || ' '`],
  ])('RED: the %s of a scheduled, a sending, a failed and a sent newsletter cannot change', (_name, change) => {
    expect(refused(`${SCHEDULED} ${to(change)}`)).toContain('newsletters: a scheduled newsletter cannot be edited')
    expect(refused(`${SENDING} ${to(change)}`)).toContain('newsletters: a sending newsletter cannot be edited')
    expect(refused(`${FAILED} ${to(change)}`)).toContain('newsletters: a failed newsletter cannot be edited')
    expect(refused(`${SENT} ${to(change)}`)).toContain('newsletters: a sent newsletter cannot be edited')
    // Not by going back to a draft in the same step either.
    expect(refused(`${SCHEDULED} ${to(`status = 'draft', scheduled_at = null, ${change}`)}`)).toContain('cannot be edited')
  })

  it('RED: nothing about a sent newsletter changes, and it cannot be removed', () => {
    for (const change of [`status = 'draft'`, `status = 'sending'`, `recipient_count = 5`, `sent_at = now() + interval '1 hour'`, `resend_broadcast_id = 'other'`]) {
      expect(refused(`${SENT} ${to(change)}`)).toContain('newsletters: a sent newsletter cannot be changed')
    }
    expect(refused(`${SENT} ${to(`sent_by = (select id from auth.users where email = 'admin@seed.test')`)}`)).toContain('a sent newsletter cannot be changed')
    expect(refused(`${SENT} delete from public.newsletters where id = '${ID}';`)).toContain('newsletters: a sent newsletter cannot be removed')
    expect(refused(`${SCHEDULED} delete from public.newsletters where id = '${ID}';`)).toContain('newsletters: a scheduled newsletter cannot be removed')
  })

  it('RED: once Resend was asked for the campaign, there is no way back to a draft', () => {
    expect(refused(`${REQUESTED} ${to(`status = 'draft', sending_at = null, campaign_requested_at = null`)}`)).toContain('a sending newsletter cannot become draft')
    expect(refused(`${REQUESTED} ${to(`status = 'failed', failure = 'x'`)} ${to(`status = 'draft', sending_at = null, campaign_requested_at = null, failure = null`)}`)).toContain('a failed newsletter cannot become draft')
    expect(refused(`${REQUESTED} ${to('campaign_requested_at = null')}`)).toContain('the campaign was already requested')
  })

  it('RED: steps that skip the way are refused', () => {
    expect(refused(`insert into public.newsletters (status, content, sending_at) values ('sending', '{}', now());`)).toContain('a newsletter starts as a draft')
    expect(refused(`${DRAFT} ${TESTED} ${to(`status = 'sent'`)}`)).toContain('a draft cannot become sent')
    expect(refused(`${SCHEDULED} ${to(`status = 'sent'`)}`)).toContain('a scheduled newsletter cannot become sent')
    expect(refused(`${SCHEDULED} ${to(`scheduled_at = now() + interval '2 days'`)}`)).toContain('cancel the newsletter to give it another time')
    expect(refused(`${SENDING} ${to(`status = 'sent', sent_at = now(), recipient_count = 4, resend_broadcast_id = 'x'`)}`)).toContain('"newsletters_sent_is_complete"')
    expect(refused(`${REQUESTED} ${to(`status = 'sent', sent_at = now(), recipient_count = 0, resend_broadcast_id = 'x'`)}`)).toContain('"newsletters_sent_is_complete"')
    expect(refused(`${SENDING} ${to(`status = 'failed'`)}`)).toContain('"newsletters_failed_says_why"')
    expect(refused(`${DRAFT} ${TESTED} ${to(`status = 'scheduled'`)}`)).toContain('"newsletters_scheduled_has_time"')
    expect(refused(`${DRAFT} ${to(`scheduled_at = now()`)}`)).toContain('"newsletters_draft_has_no_journey"')
  })

  it('RED: a newsletter that was not tested, or was changed after its test, is neither sent nor scheduled', () => {
    const go = [to(`status = 'sending', sending_at = now()`), to(`status = 'scheduled', scheduled_at = now()`)]
    for (const step of go) {
      expect(refused(`${DRAFT} ${step}`)).toContain('"newsletters_tested_as_sent"')
      expect(refused(`${DRAFT} ${TESTED} ${to(`subject = 'Changed'`)} ${step}`)).toContain('"newsletters_tested_as_sent"')
      expect(refused(`${DRAFT} ${TESTED} ${to(`html = html || '.'`)} ${step}`)).toContain('"newsletters_tested_as_sent"')
    }
  })

  it('RED: a mail without the unsubscribe link never leaves the draft, tested or not', () => {
    const tested = (html: string, text: string) => to(`html = '${html}', body_text = '${text}', tested_hash = public.newsletter_content_hash(subject, inbox_text, '${html}', '${text}')`)
    for (const [html, text] of [['<p>Hi</p>', TEXT], [HTML, 'Hi']]) {
      expect(refused(`${DRAFT} ${tested(html, text)} ${to(`status = 'sending', sending_at = now()`)}`)).toContain('"newsletters_tested_as_sent"')
    }
  })

  it('RED: a subject of two lines, content that is no object, and an unknown signature or status are refused', () => {
    expect(refused(`insert into public.newsletters (subject, content) values (E'a\\nBcc: x', '{}');`)).toContain('"newsletters_subject_one_line"')
    expect(refused(`insert into public.newsletters (inbox_text, content) values (E'a\\nb', '{}');`)).toContain('"newsletters_inbox_text_one_line"')
    expect(refused(`insert into public.newsletters (content) values ('[]');`)).toContain('"newsletters_content_object"')
    expect(refused(`insert into public.newsletters (content, signature) values ('{}', 'someone');`)).toContain('"newsletters_signature_valid"')
    expect(refused(`${DRAFT} ${to(`status = 'gone'`)}`)).toContain('a draft cannot become gone')
  })

  it('an account that is deleted leaves its sent newsletter in place, without the name', () => {
    const who = '7a220000-0000-4000-8000-0000000000aa'
    const r = run(`insert into auth.users (id, email) values ('${who}', 'gone@fa722.test'); ${DRAFT} ${TESTED}
      ${to(`status = 'sending', sending_at = now(), updated_by = '${who}', sent_by = '${who}'`)} ${to('campaign_requested_at = now()')}
      ${to(`status = 'sent', sent_at = now(), recipient_count = 4, resend_broadcast_id = 'fa-7-22-test'`)}
      delete from auth.users where id = '${who}'; select status || ' ' || (sent_by is null)::text from public.newsletters where id = '${ID}';`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('sent true')
  })
})

describe('the audit line', () => {
  it('one row per status change with the person, none for an edit, and the remover on a removed draft', () => {
    const who = (email: string) => `(select id from auth.users where email = '${email}')`
    const r = run(`${DRAFT} ${to(`subject = 'Edited', updated_by = ${who('staff@seed.test')}`)} ${TESTED}
      ${to(`status = 'scheduled', scheduled_at = now(), updated_by = ${who('staff@seed.test')}`)} ${to(`status = 'draft', scheduled_at = null, updated_by = ${who('admin@seed.test')}`)}
      select public.newsletter_delete_draft('${ID}', ${who('staff@seed.test')});
      select string_agg(a.operation || ':' || coalesce(a.old_data->>'status', '-') || '>' || coalesce(a.new_data->>'status', '-') || ':' || coalesce(u.email, '-'), ' ' order by a.id)
        from public.audit_log a left join auth.users u on u.id = a.changed_by where a.record_id = '${ID}';`)
    expect(r.err).toBe('')
    const rows = (last(r.out) ?? '').split(' ').sort()
    expect(rows).toEqual([
      'DELETE:draft>-:staff@seed.test', 'INSERT:->draft:-',
      'UPDATE:draft>scheduled:staff@seed.test', 'UPDATE:scheduled>draft:admin@seed.test',
    ])
  })

  it('RED: newsletter_delete_draft leaves a sent newsletter alone and needs a person', () => {
    const kept = run(`${SENT} select public.newsletter_delete_draft('${ID}', (select id from auth.users where email = 'admin@seed.test')) || ' ' || (select status from public.newsletters where id = '${ID}');`)
    expect(last(kept.out)).toBe('false sent')
    expect(refused(`${DRAFT} select public.newsletter_delete_draft('${ID}', null);`)).toContain('a delete needs the person who made it')
  })
})

type Who = 'anon' | 'angler' | 'guide' | 'staff' | 'admin'
const EVERYONE: Who[] = ['anon', 'angler', 'guide', 'staff', 'admin']
let guide: RoleTestUser
let guideClient: SupabaseClient<Database>
let row = ''
const client = async (who: Who): Promise<SupabaseClient<Database>> =>
  who === 'anon' ? createAnonTestClient() : who === 'guide' ? guideClient : seedSessionClient(who)

beforeAll(async () => {
  guide = await createRoleTestUser('guide')
  guideClient = createAnonTestClient()
  const { error } = await guideClient.auth.signInWithPassword({ email: guide.email, password: guide.password })
  if (error != null) throw new Error(error.message)
  const made = await createServiceClient().from('newsletters').insert({ subject: 'fa-7.22 access test', content: { blocks: [] } }).select('id').single()
  if (made.error != null) throw new Error(made.error.message)
  row = made.data.id
})
afterAll(async () => {
  localPsql(`delete from public.newsletters where id = '${row}'; delete from public.audit_log where record_id = '${row}';`)
  await guide.remove()
})

describe('who reads and writes newsletters', () => {
  it.each(['staff', 'admin'] as const)('%s reads it', async who => {
    const read = await (await client(who)).from('newsletters').select('id, subject').eq('id', row)
    expect(read.data).toEqual([{ id: row, subject: 'fa-7.22 access test' }])
  })

  it('RED: a visitor is refused, an angler and a guide see no row', async () => {
    expect((await createAnonTestClient().from('newsletters').select('id')).error).toMatchObject(DENIED)
    for (const who of ['angler', 'guide'] as const) {
      const read = await (await client(who)).from('newsletters').select('id')
      expect([read.error, read.data]).toEqual([null, []])
    }
  })

  it.each(EVERYONE)('RED: %s can neither write, change nor remove one, nor call the delete function', async who => {
    const db = await client(who)
    expect((await db.from('newsletters').insert({ content: {} })).error).toMatchObject(DENIED)
    expect((await db.from('newsletters').update({ subject: 'changed' }).eq('id', row)).error).toMatchObject(DENIED)
    expect((await db.from('newsletters').delete().eq('id', row)).error).toMatchObject(DENIED)
    expect((await db.rpc('newsletter_delete_draft', { p_id: row, p_actor: guide.id })).error).toMatchObject({ code: '42501' })
    expect(localPsql(`select subject from public.newsletters where id = '${row}'`).out).toBe('fa-7.22 access test')
  })
})

describe('the bucket newsletter-images', () => {
  const BUCKET = 'newsletter-images'
  const GIF = new Blob([new Uint8Array([71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 0, 0, 0, 59])], { type: 'image/gif' })
  const path = `fa-7-22-test/${crypto.randomUUID()}`

  it('is public, takes 5 MB a file and only JPG, PNG, GIF and WebP', () => {
    const r = localPsql(`select public::text || ' ' || file_size_limit || ' ' || array_to_string(allowed_mime_types, ',') from storage.buckets where id = '${BUCKET}'`)
    expect(r.out).toBe('true 5242880 image/jpeg,image/png,image/gif,image/webp')
  })

  it.skipIf(!storageUp).each(EVERYONE)('RED: %s cannot upload, replace, remove or ask for an upload address', async who => {
    const svc = createServiceClient().storage.from(BUCKET)
    const file = `${path}-${who}.gif`
    expect((await svc.upload(file, GIF, { contentType: 'image/gif' })).error).toBeNull()
    const bucket = (await client(who)).storage.from(BUCKET)
    expect((await bucket.upload(`${path}-${who}-own.gif`, GIF, { contentType: 'image/gif' })).error).not.toBeNull()
    expect((await bucket.upload(file, GIF, { contentType: 'image/gif', upsert: true })).error).not.toBeNull()
    expect((await bucket.createSignedUploadUrl(`${path}-${who}-signed.gif`)).error).not.toBeNull()
    await bucket.remove([file])
    expect((await svc.list('fa-7-22-test', { search: `${path.split('/')[1]}-${who}` })).data?.map(o => `fa-7-22-test/${o.name}`)).toEqual([file])
    await svc.remove([file])
  })

  it.skipIf(!storageUp)('RED: another type and a file over 5 MB are refused by the bucket itself, also with a signed address', async () => {
    const svc = createServiceClient().storage.from(BUCKET)
    const signed = async (name: string, body: Blob, contentType: string) => {
      const { data, error } = await svc.createSignedUploadUrl(name)
      if (error != null) throw new Error(error.message)
      return createAnonTestClient().storage.from(BUCKET).uploadToSignedUrl(data.path, data.token, body, { contentType })
    }
    expect((await signed(`${path}.svg`, new Blob(['<svg/>'], { type: 'image/svg+xml' }), 'image/svg+xml')).error).not.toBeNull()
    expect((await signed(`${path}.jpg`, new Blob([new Uint8Array(5242881)], { type: 'image/jpeg' }), 'image/jpeg')).error).not.toBeNull()
    const fine = await signed(`${path}.gif`, GIF, 'image/gif')
    expect(fine.error).toBeNull()
    await svc.remove([`${path}.gif`])
  })
})

describe('the footer texts', () => {
  it('stand in site_pages, hidden, and no visitor reads them as a page', async () => {
    expect(localPsql(`select visible::text || ' ' || (select string_agg(k, ',' order by k) from jsonb_object_keys(texts) k) from public.site_pages where slug = 'newsletter'`).out)
      .toBe('false footerCompany,footerReason,footerUnsubscribe')
    expect((await createAnonTestClient().from('site_pages').select('slug').eq('slug', 'newsletter')).data).toEqual([])
  })
})
