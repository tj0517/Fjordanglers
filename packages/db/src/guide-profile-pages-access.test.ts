/**
 * FA-A.45 — `guide_profile_pages` and the function that writes it (migration 20261230120000): visitors
 * read the rows of visible pages and write nothing; every write goes through the function, with the person.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestGuide, localPsql, sql, type TestGuide } from './testing/guide-facts'
import { createTestOfferPage, type TestOfferPage } from './testing/offer-page'

let guide: TestGuide
let visible: TestOfferPage
let hidden: TestOfferPage
let staffId: string
const set = (pages: string[], over: { guideId?: string; actor?: string | null } = {}) => {
  const actor = over.actor === null ? 'null' : `'${over.actor ?? staffId}'`
  return localPsql(`select public.guide_profile_pages_set('${over.guideId ?? guide.id}', array[${pages.map(p => `'${p}'`).join(',')}]::uuid[], ${actor})`)
}
const stored = () => sql(`select string_agg(page_id::text, ',' order by position) from public.guide_profile_pages where guide_id = '${guide.id}'`)

beforeAll(async () => {
  guide = await createTestGuide('FA-A.45 trips')
  visible = await createTestOfferPage({ title: 'FA-A.45 visible', visible: true })
  hidden = await createTestOfferPage({ title: 'FA-A.45 hidden' })
  staffId = sql(`select id from auth.users where email = 'staff@seed.test'`)
})
afterAll(async () => {
  sql(`delete from public.audit_log where table_name = 'guide_profile_pages' and record_id = '${guide.id}'`)
  await guide.remove()
  await visible.remove()
  await hidden.remove()
})

describe('guide_profile_pages', () => {
  it('the function stores the order, and writes an audit row only for a change', () => {
    expect(set([hidden.pageId, visible.pageId]).out).toBe('t')
    expect(set([hidden.pageId, visible.pageId]).out).toBe('f')
    expect(set([visible.pageId, hidden.pageId]).out).toBe('t')
    expect(stored()).toBe(`${visible.pageId},${hidden.pageId}`)
    expect(sql(`select count(*) || ' ' || min(changed_by::text) from public.audit_log where table_name = 'guide_profile_pages' and record_id = '${guide.id}'`)).toBe(`2 ${staffId}`)
  })

  it.each(['anon', 'authenticated'])('RED: %s sees only the visible page, writes nothing and cannot call the function', role => {
    const as = (statement: string) => localPsql(`begin; set local role ${role}; ${statement}; rollback;`)
    expect(as(`select page_id from public.guide_profile_pages where guide_id = '${guide.id}'`).out).toBe(visible.pageId)
    for (const statement of [
      `insert into public.guide_profile_pages (guide_id, page_id, position) values ('${guide.id}', '${visible.pageId}', 9)`,
      `update public.guide_profile_pages set position = 9`,
      `delete from public.guide_profile_pages`,
      `select public.guide_profile_pages_set('${guide.id}', '{}', '${staffId}')`,
    ]) expect(as(statement).err, statement).toContain('permission denied')
  })

  it('RED: a country page, a page twice, nobody’s name, an unknown guide: refused, the list stays', () => {
    const before = stored()
    const country = sql("select id from public.landing_pages where kind = 'hub' and hub_slug = 'patagonia'")
    for (const refused of [
      set([country]), set([visible.pageId, visible.pageId]), set([], { actor: null }), set([], { guideId: randomUUID() }),
    ]) expect(refused.ok).toBe(false)
    expect(stored()).toBe(before)
  })
})
