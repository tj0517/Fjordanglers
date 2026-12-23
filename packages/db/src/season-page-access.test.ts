/**
 * FA-7.20 — who reads and writes `site_pages` and `newsletter_signups`
 * (migration 20261222180000_fa_7_20_season_page.sql), and what the confirmation link does when the
 * page is switched off.
 *
 * Against the local stack, through PostgREST with the publishable key, as a browser is: `anon`, a
 * signed-in account without a panel role, `staff` and `admin`. Everyone reads a visible page and no
 * one a hidden one; no browser role writes either table; the token's hash is the server's alone.
 * What a role did is checked with psql, which sees past RLS. The page row is put back after every
 * case, and the audit rows the cases wrote are removed.
 *
 * The ONLY file in this package that switches the page on and off: files run side by side.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createAnonTestClient } from './testing/anon-client'
import { localPsql } from './testing/guide-facts'
import { seedSessionClient } from './testing/seed-session'
import { createServiceClient } from './server'

vi.mock('./env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY } }))

import { confirmSignup, requestSignup, signupStateOf } from './newsletter'
import { getSeasonPage, getSeasonPageTexts, saveSeasonPage } from './season-page'
import { checkSeasonPageTexts } from './shared/season-page/texts'

const DENIED = '42501'
const DOMAIN = '@fa720-access.test'
const SLUG = '2027'
type Role = 'anon' | 'angler' | 'staff' | 'admin'
const ROLES: Role[] = ['anon', 'angler', 'staff', 'admin']
const client = async (role: Role): Promise<SupabaseClient<Database>> => role === 'anon' ? createAnonTestClient() : seedSessionClient(role)

function sql(statement: string): string {
  const r = localPsql(statement)
  if (!r.ok) throw new Error(r.err)
  return r.out
}
/** The error a statement gets as the table's owner, in a transaction that is rolled back. */
const asOwner = (statement: string) => localPsql(`begin; ${statement}; rollback;`).err

const setVisible = (visible: boolean) => sql(`begin; alter table public.site_pages disable trigger user; update public.site_pages set visible = ${visible} where slug = '${SLUG}'; alter table public.site_pages enable trigger user; commit;`)
const pageAudit = () => JSON.parse(sql(
  `select coalesce(jsonb_agg(jsonb_build_object('op', operation, 'old', old_data->'visible', 'new', new_data->'visible', 'texts_changed', old_data->'texts' is distinct from new_data->'texts', 'by', changed_by) order by changed_at), '[]')
   from public.audit_log where table_name = 'site_pages' and changed_at >= '${startedAt}'`))

let seeded = ''
let startedAt = ''
let pageId = ''

function restore() {
  sql(`begin;
    alter table public.site_pages disable trigger user;
    update public.site_pages t set visible = s.visible, texts = s.texts, updated_at = s.updated_at, updated_by = s.updated_by
      from jsonb_populate_record(null::public.site_pages, '${seeded.replace(/'/g, "''")}'::jsonb) s where t.slug = s.slug;
    alter table public.site_pages enable trigger user;
    delete from public.audit_log where table_name = 'site_pages' and changed_at >= '${startedAt}';
    delete from public.newsletter_signups where email like '%${DOMAIN}';
    commit;`)
}

beforeAll(() => {
  seeded = sql(`select to_jsonb(t) from public.site_pages t where slug = '${SLUG}'`)
  pageId = JSON.parse(seeded).id
  startedAt = sql(`select now()::text`)
})
afterEach(restore)
afterAll(restore)

describe('site_pages — reads', () => {
  it.each(ROLES)('RED: %s reads no row of a hidden page', async role => {
    setVisible(false)
    const read = await (await client(role)).from('site_pages').select('id, slug, visible, texts')
    expect(read.error).toBeNull()
    expect(read.data).toEqual([])
  })

  it.each(ROLES)('%s reads a visible page: its texts, and nothing about who changed it', async role => {
    setVisible(true)
    const db = await client(role)
    const read = await db.from('site_pages').select('id, slug, visible, texts')
    expect(read.data?.map(r => [r.slug, r.visible, typeof r.texts])).toEqual([[SLUG, true, 'object']])

    const who = await db.from('site_pages').select('updated_by')
    expect(who.error).toMatchObject({ code: DENIED, message: 'permission denied for table site_pages' })
  })
})

describe('site_pages — writes', () => {
  it.each(ROLES)('RED: %s can neither switch the page, change its texts, add a page nor remove one', async role => {
    setVisible(false)
    const db = await client(role)
    const denied = { code: DENIED, message: 'permission denied for table site_pages' }

    expect((await db.from('site_pages').update({ visible: true }).eq('slug', SLUG)).error).toMatchObject(denied)
    expect((await db.from('site_pages').update({ texts: { heroTitle: 'changed' } }).eq('slug', SLUG)).error).toMatchObject(denied)
    expect((await db.from('site_pages').insert({ slug: `by-${role}`, texts: {} })).error).toMatchObject(denied)
    expect((await db.from('site_pages').delete().eq('slug', SLUG)).error).toMatchObject(denied)

    expect(sql(`select count(*) || ' ' || bool_or(visible) || ' ' || (texts->>'heroTitle' = $$Season\ntwo.$$) from public.site_pages where slug = '${SLUG}' group by texts`)).toBe('1 false true')
    expect(pageAudit()).toEqual([])
  })
})

describe('site_pages — the audit line', () => {
  it('writes one audit_log row per change, under the person the server names, and none for a save that changes nothing', async () => {
    setVisible(false)
    const staff = sql(`select id from auth.users where email = 'staff@seed.test'`)
    const texts = JSON.parse(seeded).texts
    const db = createServiceClient()

    await db.from('site_pages').update({ visible: true, updated_by: staff }).eq('slug', SLUG)
    await db.from('site_pages').update({ texts: { ...texts, heroText: 'A new line.' }, updated_by: staff }).eq('slug', SLUG)
    await db.from('site_pages').update({ texts: { ...texts, heroText: 'A new line.' }, visible: true, updated_by: staff }).eq('slug', SLUG)
    await db.from('site_pages').update({ visible: false, updated_by: staff }).eq('slug', SLUG)

    expect(pageAudit()).toEqual([
      { op: 'UPDATE', old: false, new: true, texts_changed: false, by: staff },
      { op: 'UPDATE', old: true, new: true, texts_changed: true, by: staff },
      { op: 'UPDATE', old: true, new: false, texts_changed: false, by: staff },
    ])
    expect(sql(`select count(*) from public.audit_log where table_name = 'site_pages' and changed_at >= '${startedAt}' and record_id = '${pageId}'`)).toBe('3')
  })
})

describe('site_pages — constraints', () => {
  it('RED: a slug in the wrong shape, a second page with one slug, and texts that are not an object are refused', () => {
    expect(asOwner(`insert into public.site_pages (slug, texts) values ('Season 2027', '{}')`)).toContain('violates check constraint "site_pages_slug_format"')
    expect(asOwner(`insert into public.site_pages (slug, texts) values ('${'a'.repeat(61)}', '{}')`)).toContain('violates check constraint "site_pages_slug_format"')
    expect(asOwner(`insert into public.site_pages (slug, texts) values ('${SLUG}', '{}')`)).toContain('violates unique constraint "site_pages_slug_key"')
    expect(asOwner(`update public.site_pages set texts = '["not", "an", "object"]' where slug = '${SLUG}'`)).toContain('violates check constraint "site_pages_texts_object"')
    expect(asOwner(`update public.site_pages set texts = null where slug = '${SLUG}'`)).toContain('violates not-null constraint')
  })
})

describe('newsletter_signups — reads and writes', () => {
  let signupId = ''
  const seed = async () => {
    await requestSignup({ email: `reader${DOMAIN}`, list: 'news', consentText: 'words', sourcePath: '/2027' })
    signupId = sql(`select id from public.newsletter_signups where email = 'reader${DOMAIN}'`)
  }

  it('RED: anon reads nothing of it, not even a count', async () => {
    await seed()
    const anon = createAnonTestClient()
    expect((await anon.from('newsletter_signups').select('id')).error).toMatchObject({ code: DENIED, message: 'permission denied for table newsletter_signups' })
    const counted = await anon.from('newsletter_signups').select('id', { count: 'exact', head: true })
    expect([counted.status, counted.count]).toEqual([401, null])
  })

  it('RED: a signed-in account without a panel role reads no row', async () => {
    await seed()
    const read = await (await client('angler')).from('newsletter_signups').select('id, email')
    expect(read.error).toBeNull()
    expect(read.data).toEqual([])
  })

  it.each(['staff', 'admin'] as const)('%s reads the sign-ups for the panel', async role => {
    await seed()
    const read = await (await client(role)).from('newsletter_signups').select('id, email, list, consent_text, source_path, requested_at, confirmed_at').eq('id', signupId)
    expect(read.error).toBeNull()
    expect(read.data?.map(r => [r.email, r.list, r.consent_text, r.confirmed_at])).toEqual([[`reader${DOMAIN}`, 'news', 'words', null]])
  })

  it.each(ROLES)('RED: %s cannot read token_hash or token_expires_at', async role => {
    await seed()
    const db = await client(role)
    for (const column of ['token_hash', 'token_expires_at', '*']) {
      expect((await db.from('newsletter_signups').select(column)).error).toMatchObject({ code: DENIED, message: 'permission denied for table newsletter_signups' })
    }
  })

  it('the server reads the hash', async () => {
    await seed()
    const read = await createServiceClient().from('newsletter_signups').select('token_hash').eq('id', signupId).single()
    expect(read.data?.token_hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it.each(ROLES)('RED: %s can neither add a sign-up, confirm one nor remove one', async role => {
    await seed()
    const db = await client(role)
    const denied = { code: DENIED, message: 'permission denied for table newsletter_signups' }

    expect((await db.from('newsletter_signups').insert({ email: `by-${role}${DOMAIN}`, list: 'news', consent_text: 'x', source_path: '/2027', token_hash: 'a'.repeat(64), token_expires_at: '2099-01-01T00:00:00Z' })).error).toMatchObject(denied)
    expect((await db.from('newsletter_signups').update({ confirmed_at: new Date().toISOString() }).eq('id', signupId)).error).toMatchObject(denied)
    expect((await db.from('newsletter_signups').delete().eq('id', signupId)).error).toMatchObject(denied)

    expect(sql(`select count(*) || ' ' || count(confirmed_at) from public.newsletter_signups where email like '%${DOMAIN}'`)).toBe('1 0')
  })
})

describe('newsletter_signups — constraints', () => {
  const insert = (over: Record<string, string>) => {
    const row = { email: `'c${DOMAIN}'`, list: `'news'`, consent_text: `'words'`, source_path: `'/2027'`, token_hash: `'${'a'.repeat(64)}'`, token_expires_at: `now()`, ...over }
    return asOwner(`insert into public.newsletter_signups (${Object.keys(row).join(', ')}) values (${Object.values(row).join(', ')})`)
  }

  it('RED: each CHECK refuses a bad row', () => {
    expect(insert({ email: `'Upper${DOMAIN}'` })).toContain('violates check constraint "newsletter_signups_email_lower"')
    expect(insert({ email: `'ab'` })).toContain('violates check constraint "newsletter_signups_email_lower"')
    expect(insert({ email: `'${'a'.repeat(250)}${DOMAIN}'` })).toContain('violates check constraint "newsletter_signups_email_lower"')
    expect(insert({ list: `'vip'` })).toContain('violates check constraint "newsletter_signups_list_valid"')
    expect(insert({ consent_text: `''` })).toContain('violates check constraint "newsletter_signups_consent_not_empty"')
    expect(insert({ consent_text: `'${'w'.repeat(1001)}'` })).toContain('violates check constraint "newsletter_signups_consent_not_empty"')
    expect(insert({ token_hash: `'the-token-itself'` })).toContain('violates check constraint "newsletter_signups_token_hash_shape"')
  })

  it('RED: one address once per list, and one hash once', async () => {
    await requestSignup({ email: `taken${DOMAIN}`, list: 'news', consentText: 'words', sourcePath: '/2027' })
    const hash = sql(`select token_hash from public.newsletter_signups where email = 'taken${DOMAIN}'`)
    expect(insert({ email: `'taken${DOMAIN}'` })).toContain('violates unique constraint "newsletter_signups_email_list_key"')
    expect(insert({ token_hash: `'${hash}'` })).toContain('violates unique constraint "newsletter_signups_token_hash_key"')
    expect(insert({ confirmed_at: 'now()', email: `'ok${DOMAIN}'` })).toBe('')
  })
})

describe('the page switched off after a sign-up', () => {
  it('a link from a sign-up made while the page was on still confirms; the public read stays empty', async () => {
    setVisible(true)
    expect(await getSeasonPage()).not.toBeNull()
    const token = await requestSignup({ email: `switched${DOMAIN}`, list: 'news', consentText: 'words', sourcePath: '/2027' })

    setVisible(false)
    expect(await getSeasonPage()).toBeNull()
    expect(await signupStateOf(token)).toEqual({ state: 'pending', current: true, list: 'news' })
    expect((await getSeasonPageTexts())?.confirmHeading).toBe(JSON.parse(seeded).texts.confirmHeading)

    await confirmSignup(token)
    expect(sql(`select confirmed_at is not null from public.newsletter_signups where email = 'switched${DOMAIN}'`)).toBe('t')
    expect(await signupStateOf(token)).toEqual({ state: 'confirmed', current: true, list: 'news' })
    expect(await getSeasonPage()).toBeNull()
  })
})

describe('saveSeasonPage — what the panel saves is what the site reads', () => {
  it('switching on makes the public read return the saved text; switching off hides it again', async () => {
    setVisible(false)
    const staff = sql(`select id from auth.users where email = 'staff@seed.test'`)
    const checked = checkSeasonPageTexts({ ...JSON.parse(seeded).texts, heroText: 'Saved in the panel.' })
    if (!checked.ok) throw new Error('seed texts do not pass the check')

    expect(await saveSeasonPage(checked.texts, true, staff)).toBe(true)
    expect((await getSeasonPage())?.heroText).toBe('Saved in the panel.')

    expect(await saveSeasonPage(checked.texts, false, staff)).toBe(true)
    expect(await getSeasonPage()).toBeNull()
  })
})
