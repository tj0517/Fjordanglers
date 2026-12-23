/**
 * FA-A.11 — withdraw, values typed by a person, the price clash and the list counts, against the real
 * local database (fuse in apps/web/src/tests/setup.ts). Own guides, removed afterwards.
 */
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest'
import { createServiceClient } from '../server'
import { GUIDE_CARD_KEYS } from '../shared/guides/fields'
import { createAnonTestClient } from '../testing/anon-client'
import { auditOf, breakSavesOf, createTestGuide, localPsql, type TestGuide } from '../testing/guide-facts'
import { createRoleTestUser, type RoleTestUser } from '../testing/role-user'
import { addGuideField, confirmGuideField, rejectGuideField, withdrawGuideField } from './fields'
import { decideGuideField, decidePriceEntry, listGuides, readGuideCard } from './overview'
import { addPriceEntry, confirmPriceEntry, correctPriceEntry, withdrawPriceEntry, type PriceEntryContent } from './price-list'
import { seedGuideFieldsFromOldColumns } from './seed-from-old-columns'

let staff: RoleTestUser
let guide: TestGuide
let other: TestGuide

beforeAll(async () => { staff = await createRoleTestUser('staff') })
afterAll(async () => { await staff.remove() })
beforeEach(async () => {
  guide = await createTestGuide('FA-A.11 test guide')
  other = await createTestGuide('FA-A.11 other guide')
})
afterEach(async () => { await guide.remove(); await other.remove() })

const OLD: PriceEntryContent = {
  name: 'Full day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: 110_000 }],
}
const NEW: PriceEntryContent = { ...OLD, prices: [{ anglers: 2, priceCents: 120_000 }] }

const add = (entry: PriceEntryContent, answer?: Parameters<typeof addPriceEntry>[0]['answer']) =>
  addPriceEntry({ guideId: guide.id, entry, actorId: staff.id, answer })
const confirmed = async () => (await guide.prices()).filter(p => p.state === 'confirmed')

describe('withdraw', () => {
  it('a field value leaves the current data, stays in history, and audit_log has the person', async () => {
    const id = await guide.propose('base', 'Taupō')
    await confirmGuideField(id, staff.id)
    await withdrawGuideField(id, staff.id)

    const { base } = await guide.fields()
    expect(base).toMatchObject({ confirmed: null, proposed: [], history: [{ id, state: 'superseded', value: 'Taupō' }] })
    expect((await auditOf(id)).at(-1)).toMatchObject({
      operation: 'UPDATE', changed_by: staff.id, old_data: { state: 'confirmed' }, new_data: { state: 'superseded' },
    })
  })

  it('a price entry likewise', async () => {
    const id = await add(OLD)
    await withdrawPriceEntry(id, staff.id)
    expect(await guide.prices()).toMatchObject([{ id, state: 'superseded' }])
    expect((await auditOf(id)).at(-1)).toMatchObject({ changed_by: staff.id, old_data: { state: 'confirmed' }, new_data: { state: 'superseded' } })
  })

  it('the old-column seed does not bring a withdrawn value back', async () => {
    const seeded = async () => (await guide.fields()).country
    await seedGuideFieldsFromOldColumns([guide.id])
    const id = (await seeded()).proposed[0].id
    await confirmGuideField(id, staff.id)
    await withdrawGuideField(id, staff.id)

    expect(await seedGuideFieldsFromOldColumns([guide.id])).toMatchObject({ proposed: 0 })
    expect(await seeded()).toMatchObject({ confirmed: null, proposed: [] })
  })

  it('RED: only a confirmed row, once, by a person', async () => {
    const value = await guide.propose('base', 'Taupō')
    const entry = await guide.proposePrice(OLD)
    await expect(withdrawGuideField(value, staff.id)).rejects.toMatchObject({ code: 'already_decided' })
    await expect(withdrawPriceEntry(entry, staff.id)).rejects.toMatchObject({ code: 'already_decided' })
    await confirmGuideField(value, staff.id)
    for (const fn of ['guide_field_withdraw', 'guide_price_entry_withdraw']) {
      const r = localPsql(`select public.${fn}('${value}', null)`)
      expect(r.err, fn).toContain('a decision needs the person who made it')
    }
    expect((await guide.fields()).base.confirmed?.id).toBe(value)
  })
})

describe('a value typed by a person', () => {
  it('is confirmed at once, with the person', async () => {
    const id = await addGuideField({ guideId: guide.id, key: 'base', value: ' Taupō ', actorId: staff.id })
    expect((await guide.fields()).base.confirmed).toMatchObject({ id, value: 'Taupō', sourceKind: 'person', decidedBy: staff.id })
    expect(await auditOf(id)).toMatchObject([{ operation: 'INSERT', changed_by: staff.id }])
  })

  it('equal to a waiting proposal confirms that one, so the source stays', async () => {
    const id = await guide.propose('base', 'Taupō')
    expect(await addGuideField({ guideId: guide.id, key: 'base', value: 'Taupō', actorId: staff.id })).toBe(id)
    expect((await guide.fields()).base).toMatchObject({ confirmed: { id, sourceKind: 'conversation' }, proposed: [] })
  })

  it('RED: does not replace what somebody confirmed first', async () => {
    const first = await addGuideField({ guideId: guide.id, key: 'base', value: 'Taupō', actorId: staff.id })
    await expect(addGuideField({ guideId: guide.id, key: 'base', value: 'Tūrangi', actorId: staff.id })).rejects.toMatchObject({ code: 'already_decided' })
    expect((await guide.fields()).base.confirmed?.id).toBe(first)
  })
})

describe('two prices for the same thing', () => {
  it('RED: without an answer a second confirmed entry is refused, however it is saved, and nothing changes', async () => {
    await add(OLD)
    const proposal = await guide.proposePrice(NEW)
    const half = await add({ ...NEW, name: 'Half day' })
    const before = await guide.prices()

    const common = { guideId: guide.id, actorId: staff.id }
    const attempts = {
      add:                () => add(NEW),
      'other case':       () => add({ ...NEW, name: '  FULL day ' }),
      confirm:            () => confirmPriceEntry({ ...common, entryId: proposal }),
      'correct proposal': () => correctPriceEntry({ ...common, entryId: proposal, entry: { ...NEW, validFrom: '2027-01-01' } }),
      'correct confirmed': () => correctPriceEntry({ ...common, entryId: half, entry: NEW }),
    }
    for (const [name, attempt] of Object.entries(attempts)) {
      await expect(attempt(), name).rejects.toMatchObject({ code: 'clash' })
      expect(await guide.prices(), name).toEqual(before)
    }
  })

  it('RED: the database refuses it without the new function too', async () => {
    await add(OLD)
    const proposal = await guide.proposePrice(NEW)
    const old = localPsql(`select public.guide_price_entry_confirm('${proposal}', '${staff.id}')`)
    expect(old.err).toContain('23P01')
    expect(old.err).toContain('guide_price_entries_no_clash')
    const raw = localPsql(`insert into public.guide_price_entries (guide_id, name, currency, state, source_kind, decided_at)
                           values ('${guide.id}', ' full DAY ', 'NZD', 'confirmed', 'person', now())`)
    expect(raw.err).toContain('23P01')
  })

  it('RED: two people at once: one entry is confirmed, the other gets the question', async () => {
    const results = await Promise.allSettled([add(OLD), add(NEW)])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(results.find(r => r.status === 'rejected')).toMatchObject({ reason: { code: 'clash' } })
    expect(await confirmed()).toHaveLength(1)
  })

  it('another name, another area, other days or another guide do not clash', async () => {
    const areaId = await guide.area('Lake Taupō', staff.id)
    await add({ ...OLD, validTo: '2026-08-31' })
    await add({ ...NEW, name: 'Half day' })
    await add({ ...NEW, areaId })
    await add({ ...NEW, validFrom: '2026-09-01' })
    await addPriceEntry({ guideId: other.id, entry: NEW, actorId: staff.id })
    expect(await confirmed()).toHaveLength(4)
    await expect(add({ ...NEW, areaId })).rejects.toMatchObject({ code: 'clash' })
    await expect(add({ ...NEW, validFrom: '2026-08-31', validTo: '2026-08-31' })).rejects.toMatchObject({ code: 'clash' })
  })

  it('replace: the new one is confirmed with its source, the old one is history', async () => {
    const old = await add(OLD)
    const proposal = await guide.proposePrice(NEW)
    await confirmPriceEntry({ guideId: guide.id, entryId: proposal, actorId: staff.id, answer: { replace: [old] } })
    expect(await confirmed()).toMatchObject([{ id: proposal, sourceKind: 'conversation', prices: NEW.prices }])
    expect((await auditOf(old)).at(-1)).toMatchObject({ changed_by: staff.id, new_data: { state: 'superseded' } })
  })

  it('keep both: two confirmed entries with dates that do not overlap', async () => {
    const old = await add(OLD)
    const proposal = await guide.proposePrice(NEW)
    await correctPriceEntry({
      guideId: guide.id, entryId: proposal, entry: { ...NEW, validFrom: '2026-09-01' }, actorId: staff.id,
      answer: { redate: [{ id: old, validFrom: null, validTo: '2026-08-31' }] },
    })
    const byStart = (await confirmed()).sort((a, b) => (a.validFrom ?? '').localeCompare(b.validFrom ?? ''))
    expect(byStart).toMatchObject([
      { correctsId: old, validTo: '2026-08-31', prices: OLD.prices },
      { correctsId: proposal, validFrom: '2026-09-01', prices: NEW.prices },
    ])
  })

  it('RED: keep both with overlapping dates is refused and nothing changes', async () => {
    const old = await add(OLD)
    const before = await guide.prices()
    await expect(add({ ...NEW, validFrom: '2026-09-01' }, { redate: [{ id: old, validFrom: null, validTo: '2026-09-01' }] }))
      .rejects.toMatchObject({ code: 'clash' })
    expect(await guide.prices()).toEqual(before)
  })

  it('RED: the answer cannot touch another guide, or an entry somebody already replaced', async () => {
    const theirs = await addPriceEntry({ guideId: other.id, entry: OLD, actorId: staff.id })
    await expect(add(NEW, { replace: [theirs] })).rejects.toMatchObject({ code: 'not_found' })
    const old = await add(OLD)
    await withdrawPriceEntry(old, staff.id)
    await expect(add(NEW, { replace: [old] })).rejects.toMatchObject({ code: 'already_decided' })
    expect(await confirmed()).toEqual([])
    expect((await other.prices()).map(p => p.state)).toEqual(['confirmed'])
  })
})

it('RED: a failing audit write leaves nothing changed', async () => {
  const value = await addGuideField({ guideId: guide.id, key: 'base', value: 'Taupō', actorId: staff.id })
  const old = await add(OLD)
  const before = [await guide.fields(), await guide.prices()]
  const repair = breakSavesOf(guide.id)
  try {
    for (const attempt of [
      () => withdrawGuideField(value, staff.id),
      () => addGuideField({ guideId: guide.id, key: 'region', value: 'Waikato', actorId: staff.id }),
      () => withdrawPriceEntry(old, staff.id),
      () => add(NEW, { replace: [old] }),
    ]) {
      await expect(attempt()).rejects.toThrow('audit_log is down')
      expect([await guide.fields(), await guide.prices()]).toEqual(before)
    }
  } finally {
    repair()
  }
})

it('RED: anon and signed-in sessions, staff included, cannot execute the new functions', async () => {
  const value = await addGuideField({ guideId: guide.id, key: 'base', value: 'Taupō', actorId: staff.id })
  const entry = await add(OLD)
  const session = createAnonTestClient()
  const { error } = await session.auth.signInWithPassword({ email: staff.email, password: staff.password })
  if (error != null) throw error

  for (const client of [createAnonTestClient(), session]) {
    const calls = [
      await client.rpc('guide_field_add', { p_guide_id: guide.id, p_field_key: 'region', p_value: 'X', p_actor: staff.id }),
      await client.rpc('guide_field_withdraw', { p_id: value, p_actor: staff.id }),
      await client.rpc('guide_price_entry_withdraw', { p_id: entry, p_actor: staff.id }),
      await client.rpc('guide_price_entry_save', { p_guide_id: guide.id, p_actor: staff.id, p_name: 'X', p_currency: 'NZD', p_prices: { 1: 1 } }),
    ]
    expect(calls.map(c => c.error?.code)).toEqual(Array(4).fill('42501'))
  }
  const granted = localPsql(`select string_agg(distinct r.rolname, ',') from pg_proc p, pg_roles r
    where p.proname in ('guide_field_add', 'guide_field_withdraw', 'guide_price_entry_withdraw', 'guide_price_entry_save')
      and r.rolname in ('anon', 'authenticated', 'service_role') and has_function_privilege(r.oid, p.oid, 'EXECUTE')`)
  expect(granted.out).toBe('service_role')
})

describe('the card', () => {
  it('RED: a decision about a value or an entry of another guide is refused', async () => {
    const value = await other.propose('base', 'Taupō')
    const entry = await other.proposePrice(OLD)
    const common = { guideId: guide.id, actorId: staff.id }
    await expect(decideGuideField({ ...common, valueId: value, decision: { kind: 'confirm' } })).rejects.toMatchObject({ code: 'not_found' })
    for (const kind of ['confirm', 'reject', 'withdraw'] as const) {
      await expect(decidePriceEntry({ ...common, entryId: entry, decision: { kind } }), kind).rejects.toMatchObject({ code: 'not_found' })
    }
    expect((await other.fields()).base.proposed).toHaveLength(1)
    expect(await other.prices()).toMatchObject([{ state: 'proposed' }])
  })

  it('a correction moves the entry to the area chosen in the form, or to all areas', async () => {
    const areaId = await guide.area('Lake Taupō', staff.id)
    const correct = async (entryId: string, entry: PriceEntryContent) =>
      decidePriceEntry({ guideId: guide.id, entryId, actorId: staff.id, decision: { kind: 'correct', entry } })
    await correct(await add(OLD), { ...OLD, areaId })
    const [moved] = await confirmed()
    expect(moved).toMatchObject({ areaId, prices: OLD.prices })
    await correct(moved.id, NEW)
    expect(await confirmed()).toMatchObject([{ areaId: null, prices: NEW.prices }])
  })

  it('names the people who decided; an account without a name by its e-mail; no such guide is null', async () => {
    await addGuideField({ guideId: guide.id, key: 'base', value: 'Taupō', actorId: staff.id })
    expect((await readGuideCard(guide.id))?.people).toEqual({ [staff.id]: staff.email })
    expect(await readGuideCard('a1100000-0000-4000-8000-0000000000ff')).toBeNull()
  })
})

describe('the list', () => {
  const item = async (id: string) => (await listGuides()).find(g => g.id === id)

  it('counts proposals of fields and prices as waiting, and shows unconfirmed country and base as such', async () => {
    const country = await guide.propose('country', 'New Zealand')
    await guide.propose('base', 'Taupō')
    const second = await guide.propose('base', 'Tūrangi')
    await guide.proposePrice(OLD)
    await addGuideField({ guideId: guide.id, key: 'cooperation_status', value: 'active', actorId: staff.id })
    expect(await item(guide.id)).toEqual({
      id: guide.id, name: guide.name, status: 'active', confirmed: 1, waiting: 4,
      country: { confirmed: false, values: ['New Zealand'] }, base: { confirmed: false, values: ['Taupō', 'Tūrangi'] },
    })

    await confirmGuideField(country, staff.id)
    await rejectGuideField(second, staff.id)
    expect(await item(guide.id)).toMatchObject({
      confirmed: 2, waiting: 2, country: { confirmed: true, values: ['New Zealand'] }, base: { confirmed: false, values: ['Taupō'] },
    })
    expect(await item(other.id)).toMatchObject({ status: null, country: null, base: null, confirmed: 0, waiting: 0 })
  })

  it('counts are complete with more than 1000 value rows in the database, where one read stops at 1000', async () => {
    const db = createServiceClient()
    const many = await Promise.all(Array.from({ length: 26 }, (_, i) => createTestGuide(`FA-A.11 many ${i}`)))
    try {
      const rows = many.flatMap(g => GUIDE_CARD_KEYS.map(field_key => ({
        guide_id: g.id, field_key, value: 'x', state: 'confirmed', source_kind: 'person', decided_at: new Date().toISOString(),
      })))
      // Not a field of the card: the count must leave it out.
      rows.push({ ...rows[0], field_key: 'agreement_proof' })
      const { error } = await db.from('guide_field_values').insert(rows)
      if (error != null) throw error

      const { count } = await db.from('guide_field_values').select('id', { count: 'exact', head: true })
      expect(count).toBeGreaterThan(1000)
      expect((await db.from('guide_field_values').select('id')).data).toHaveLength(1000)

      const list = await listGuides()
      const ids = new Set(many.map(g => g.id))
      expect(list.filter(g => ids.has(g.id)).map(g => g.confirmed)).toEqual(Array(26).fill(42))
    } finally {
      await Promise.all(many.map(g => g.remove()))
    }
  }, 60_000)
})
