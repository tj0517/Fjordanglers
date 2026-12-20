/**
 * FA-A.12 — guide areas in the real local database (fuse in apps/web/src/tests/setup.ts): what a shape
 * may be, what a price can be pinned to, deleting an area with prices, and who can reach any of it.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Database } from '../database.types'
import { createServiceClient } from '../server'
import { createAnonTestClient } from '../testing/anon-client'
import { auditOf, breakSavesOf, createTestGuide, localPsql, squares, type TestGuide } from '../testing/guide-facts'
import { createRoleTestUser, type RoleTestUser } from '../testing/role-user'
import { addGuideArea, deleteGuideArea, readGuideAreas, renameGuideArea, reshapeGuideArea } from './areas'
import { addPriceEntry, correctPriceEntry, proposePriceEntry, type PriceEntryContent } from './price-list'

const db = createServiceClient()
const TAUPO: [number, number] = [175.8, -38.9]
const ROTORUA: [number, number] = [176.2, -38.1]
const FULL_DAY: PriceEntryContent = {
  name: 'Full day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: 110_000 }],
}
const HALF_DAY: PriceEntryContent = { ...FULL_DAY, name: 'Half day' }

let staff: RoleTestUser
let guide: TestGuide
let other: TestGuide
let lake = ''

beforeAll(async () => { staff = await createRoleTestUser('staff') })
afterAll(async () => { await staff.remove() })
beforeEach(async () => {
  guide = await createTestGuide('FA-A.12 test guide')
  other = await createTestGuide('FA-A.12 other guide')
  lake = await guide.area('Lake Taupō', staff.id)
})
afterEach(async () => { await guide.remove(); await other.remove() })

async function areaRows(guideId = guide.id) {
  const { data, error } = await db.from('guide_areas').select('*').eq('guide_id', guideId).order('created_at').order('id')
  if (error != null) throw error
  return data
}
const state = async () => ({ areas: await areaRows(), prices: await guide.prices() })
const add = (entry: PriceEntryContent) => addPriceEntry({ guideId: guide.id, entry, actorId: staff.id })
const pinned = async () => (await guide.prices()).filter(p => p.areaId === lake && ['proposed', 'confirmed'].includes(p.state)).map(p => p.id)

type DeleteArgs = Partial<Database['public']['Functions']['guide_area_delete']['Args']>
const remove = async (args: DeleteArgs = {}) => db.rpc('guide_area_delete', {
  p_guide_id: guide.id, p_id: lake, p_version: 1, p_actor: staff.id, p_pinned: await pinned(), ...args,
})
const createSql = (geojson: string, name = 'X') =>
  localPsql(`select public.guide_area_create('${guide.id}', '${name}', '${geojson}', '${staff.id}')`)

describe('an area', () => {
  it('keeps its name and both separate shapes, and records who drew it', async () => {
    const shape = squares(TAUPO, ROTORUA)
    const id = await guide.area('  Two lakes ', staff.id, shape)
    const row = (await areaRows()).find(a => a.id === id)
    expect(row).toMatchObject({ name: 'Two lakes', version: 1, created_by: staff.id, deleted_at: null })
    expect(row?.shape).toMatchObject({ type: 'MultiPolygon', coordinates: shape.coordinates })
    expect(await auditOf(id)).toMatchObject([{ operation: 'INSERT', changed_by: staff.id, new_data: { name: 'Two lakes' } }])
  })

  it('renaming and reshaping keep the pinned prices; each writes an audit row with the person', async () => {
    const price = await add({ ...FULL_DAY, areaId: lake })
    const common = { p_guide_id: guide.id, p_id: lake, p_actor: staff.id }
    expect((await db.rpc('guide_area_rename', { ...common, p_version: 1, p_name: 'Taupō' })).error).toBeNull()
    expect((await db.rpc('guide_area_reshape', { ...common, p_version: 2, p_shape: squares(ROTORUA) })).error).toBeNull()

    expect(await areaRows()).toMatchObject([{ id: lake, name: 'Taupō', version: 3, shape: squares(ROTORUA) }])
    expect(await guide.prices()).toMatchObject([{ id: price, state: 'confirmed', areaId: lake }])
    expect(await auditOf(lake)).toMatchObject([
      { operation: 'INSERT', changed_by: staff.id },
      { operation: 'UPDATE', changed_by: staff.id, old_data: { name: 'Lake Taupō' }, new_data: { name: 'Taupō' } },
      { operation: 'UPDATE', changed_by: staff.id, old_data: { shape: squares(TAUPO) }, new_data: { shape: squares(ROTORUA) } },
    ])
  })

  it('areas of one guide may overlap, and two guides may use the same name', async () => {
    await guide.area('Western bays', staff.id, squares(TAUPO))
    await other.area('Lake Taupō', staff.id)
    expect([(await areaRows()).length, (await areaRows(other.id)).length]).toEqual([2, 1])
  })
})

describe('RED: the database refuses', () => {
  const ring = (points: string) => `{"type":"MultiPolygon","coordinates":[[[${points}]]]}`
  const many = Array.from({ length: 2000 }, (_, i) => {
    const angle = (2 * Math.PI * i) / 2000
    return `[${Math.cos(angle).toFixed(6)},${Math.sin(angle).toFixed(6)}]`
  })

  it.each([
    ['a point', '{"type":"Point","coordinates":[175,-38]}', 'Geometry type (Point) does not match column type (MultiPolygon)'],
    ['a line', '{"type":"LineString","coordinates":[[175,-38],[176,-39]]}', 'Geometry type (LineString) does not match column type (MultiPolygon)'],
    ['an empty shape', '{"type":"MultiPolygon","coordinates":[]}', 'guide_areas_shape_not_empty'],
    ['a self-crossing polygon', ring('[0,0],[2,2],[2,0],[0,2],[0,0]'), 'guide_areas_shape_valid'],
    ['a shape outside the world', ring('[179,0],[181,0],[181,1],[179,0]'), 'guide_areas_shape_in_world'],
    ['more than 2000 points', ring([...many, many[0]].join(',')), 'guide_areas_shape_size'],
  ])('%s', async (_name, geojson, reason) => {
    const before = await state()
    const refused = createSql(geojson)
    expect(refused.ok).toBe(false)
    expect(refused.err).toContain(reason)
    expect(await state()).toEqual(before)
  })

  it('a second area with the same name in another case, until the first one is deleted', async () => {
    const again = () => db.rpc('guide_area_create', { p_guide_id: guide.id, p_name: ' LAKE taupō ', p_shape: squares(ROTORUA), p_actor: staff.id })
    expect((await again()).error).toMatchObject({ code: '23505', message: expect.stringContaining('guide_areas_one_name') })
    const second = await guide.area('Rotorua', staff.id)
    const rename = await db.rpc('guide_area_rename', { p_guide_id: guide.id, p_id: second, p_version: 1, p_name: 'lake taupō', p_actor: staff.id })
    expect(rename.error?.code).toBe('23505')

    expect((await remove()).error).toBeNull()
    expect((await again()).error).toBeNull()
  })

  it('a name that is empty or too long, and a change without a person', async () => {
    for (const name of ['  ', 'x'.repeat(101)]) {
      expect(createSql(JSON.stringify(squares(TAUPO)), name).err).toContain('guide_areas_name_shape')
    }
    const shape = JSON.stringify(squares(TAUPO))
    for (const call of [
      `guide_area_create('${guide.id}', 'X', '${shape}', null)`,
      `guide_area_rename('${guide.id}', '${lake}', 1, 'X', null)`,
      `guide_area_reshape('${guide.id}', '${lake}', 1, '${shape}', null)`,
      `guide_area_delete('${guide.id}', '${lake}', 1, null)`,
    ]) expect(localPsql(`select public.${call}`).err, call).toContain('a decision needs the person who made it')
  })

  it('a change of another guide’s area, of a deleted one, and of one somebody changed meanwhile', async () => {
    const common = { p_id: lake, p_actor: staff.id }
    const attempts = (guideId: string, version: number) => Promise.all([
      db.rpc('guide_area_rename', { ...common, p_guide_id: guideId, p_version: version, p_name: 'X' }),
      db.rpc('guide_area_reshape', { ...common, p_guide_id: guideId, p_version: version, p_shape: squares(ROTORUA) }),
      db.rpc('guide_area_delete', { ...common, p_guide_id: guideId, p_version: version }),
    ])
    const codes = async (guideId: string, version: number) => (await attempts(guideId, version)).map(r => r.error?.code)
    expect(await codes(other.id, 1)).toEqual(['P0002', 'P0002', 'P0002'])

    await db.rpc('guide_area_rename', { ...common, p_guide_id: guide.id, p_version: 1, p_name: 'Taupō' })
    expect(await codes(guide.id, 1)).toEqual(['55000', '55000', '55000'])
    expect(await areaRows()).toMatchObject([{ name: 'Taupō', version: 2, deleted_at: null }])

    expect((await remove({ p_version: 2 })).error).toBeNull()
    expect(await codes(guide.id, 3)).toEqual(['P0002', 'P0002', 'P0002'])
  })
})

describe('RED: a price cannot be pinned to another guide’s area or to a deleted one', () => {
  it.each(['another guide’s', 'a deleted'])('%s area', async (which) => {
    const areaId = which === 'a deleted' ? lake : await other.area('Theirs', staff.id)
    const own = await add(FULL_DAY)
    const waiting = await guide.proposePrice(HALF_DAY)
    if (which === 'a deleted') expect((await remove()).error).toBeNull()
    const before = await guide.prices()

    const common = { guideId: guide.id, actorId: staff.id }
    const source = { kind: 'conversation', ref: 'test:pin', quote: 'x' } as const
    const attempts = {
      add:                 () => add({ ...HALF_DAY, areaId }),
      propose:             () => proposePriceEntry({ ...common, entry: { ...HALF_DAY, areaId }, source }),
      'correct confirmed': () => correctPriceEntry({ ...common, entryId: own, entry: { ...FULL_DAY, areaId } }),
      'correct proposal':  () => correctPriceEntry({ ...common, entryId: waiting, entry: { ...HALF_DAY, areaId } }),
    }
    for (const [name, attempt] of Object.entries(attempts)) {
      await expect(attempt(), name).rejects.toMatchObject({ code: 'not_found' })
    }
    const raw = localPsql(`update public.guide_price_entries set area_id = '${areaId}' where id = '${own}'`)
    expect(raw.err).toContain('P0002')
    expect(await guide.prices()).toEqual(before)
  })

  it('the foreign key holds for history too, where the trigger does not look', async () => {
    const theirs = await other.area('Theirs', staff.id)
    for (const areaId of [theirs, 'a1200000-0000-4000-8000-0000000000ff']) {
      const raw = localPsql(`insert into public.guide_price_entries (guide_id, name, area_id, currency, state, source_kind, decided_at)
                             values ('${guide.id}', 'X', '${areaId}', 'NZD', 'rejected', 'person', now())`)
      expect(raw.err).toContain('guide_price_entries_area_fkey')
    }
  })

  it('a proposal already known for a deleted area is refused, not answered "already known"', async () => {
    const source = { kind: 'conversation', ref: 'test:known', quote: 'x' } as const
    const propose = () => proposePriceEntry({ guideId: guide.id, entry: { ...FULL_DAY, areaId: lake }, source, actorId: null })
    expect(await propose()).not.toBeNull()
    expect(await propose()).toBeNull()
    expect((await remove({ p_choice: 'history' })).error).toBeNull()
    await expect(propose()).rejects.toMatchObject({ code: 'not_found' })
  })
})

describe('deleting an area', () => {
  it('without prices only marks it, with the person', async () => {
    expect((await remove()).error).toBeNull()
    const [row] = await areaRows()
    expect(row).toMatchObject({ id: lake, name: 'Lake Taupō', deleted_by: staff.id })
    expect(row.deleted_at).not.toBeNull()
    expect((await auditOf(lake)).at(-1)).toMatchObject({ operation: 'UPDATE', changed_by: staff.id, old_data: { deleted_at: null } })
  })

  it('RED: with prices and no choice, or with prices the person did not see, nothing changes', async () => {
    await add({ ...FULL_DAY, areaId: lake })
    const seen = await pinned()
    await guide.proposePrice({ ...HALF_DAY, areaId: lake })
    const before = await state()
    expect((await remove()).error).toMatchObject({ code: '55006', message: expect.stringContaining('say what happens to them') })
    expect((await remove({ p_choice: 'all_areas', p_pinned: seen })).error?.code).toBe('55000')
    expect((await remove({ p_choice: 'burn' })).error?.code).toBe('22023')
    expect(await state()).toEqual(before)
  })

  it('"all areas": confirmed prices stay valid without it, proposals keep waiting with their source, history knows the area', async () => {
    const price = await add({ ...FULL_DAY, areaId: lake })
    const waiting = await guide.proposePrice({ ...HALF_DAY, areaId: lake }, 'half a day is 600')
    expect((await remove({ p_choice: 'all_areas' })).error).toBeNull()

    const prices = await guide.prices()
    expect(prices).toHaveLength(3)
    expect(prices.find(p => p.id === price)).toMatchObject({ state: 'superseded', areaId: lake })
    const moved = prices.find(p => p.correctsId === price)
    expect(moved).toMatchObject({ ...FULL_DAY, state: 'confirmed', decidedBy: staff.id })
    expect(prices.find(p => p.id === waiting)).toMatchObject({ ...HALF_DAY, state: 'proposed', sourceQuote: 'half a day is 600' })
    for (const id of [price, moved?.id ?? '', waiting]) expect((await auditOf(id)).at(-1)?.changed_by, id).toBe(staff.id)
    expect((await auditOf(waiting)).at(-1)).toMatchObject({ old_data: { area_id: lake }, new_data: { area_id: null } })
  })

  it('"history": confirmed prices are superseded and proposals rejected, both still with the area', async () => {
    const price = await add({ ...FULL_DAY, areaId: lake })
    const waiting = await guide.proposePrice({ ...HALF_DAY, areaId: lake })
    const elsewhere = await add(FULL_DAY)
    expect((await remove({ p_choice: 'history' })).error).toBeNull()
    const prices = await guide.prices()
    expect(prices.find(p => p.id === price)).toMatchObject({ state: 'superseded', areaId: lake })
    expect(prices.find(p => p.id === waiting)).toMatchObject({ state: 'rejected', areaId: lake, decidedBy: staff.id })
    expect(prices.find(p => p.id === elsewhere)).toMatchObject({ state: 'confirmed', areaId: null })
  })

  describe('with a price already valid for all areas', () => {
    let here = ''
    let everywhere = ''
    beforeEach(async () => {
      everywhere = await add({ ...FULL_DAY, prices: [{ anglers: 2, priceCents: 100_000 }] })
      here = await add({ ...FULL_DAY, areaId: lake })
    })
    const current = async () => (await guide.prices()).filter(p => p.state === 'confirmed')
      .map(p => [p.areaId, p.prices[0].priceCents, p.validFrom, p.validTo])
      .sort((a, b) => Number(a[1]) - Number(b[1]))

    it('RED: without an answer, or with dates that overlap, it is refused and nothing changes', async () => {
      const before = await state()
      expect((await remove({ p_choice: 'all_areas' })).error).toMatchObject({ code: '23P01', message: expect.stringContaining('guide_price_entries_no_clash') })
      const overlap = [{ id: here, valid_from: '2027-01-01', valid_to: null }, { id: everywhere, valid_from: null, valid_to: '2027-01-01' }]
      expect((await remove({ p_choice: 'all_areas', p_redate: overlap })).error?.code).toBe('23P01')
      expect(await state()).toEqual(before)
    })

    it('the moved one stays', async () => {
      expect((await remove({ p_choice: 'all_areas', p_replace: [everywhere] })).error).toBeNull()
      expect(await current()).toEqual([[null, 110_000, null, null]])
    })

    it('the one for all areas stays', async () => {
      expect((await remove({ p_choice: 'all_areas', p_replace: [here] })).error).toBeNull()
      expect(await current()).toEqual([[null, 100_000, null, null]])
      expect((await guide.prices()).find(p => p.id === here)).toMatchObject({ state: 'superseded', areaId: lake })
    })

    it('both stay, with dates that do not overlap', async () => {
      const dates = [{ id: here, valid_from: '2027-01-01', valid_to: null }, { id: everywhere, valid_from: null, valid_to: '2026-12-31' }]
      expect((await remove({ p_choice: 'all_areas', p_redate: dates })).error).toBeNull()
      expect(await current()).toEqual([[null, 100_000, null, '2026-12-31'], [null, 110_000, '2027-01-01', null]])
    })

    it('RED: the answer reaches only these prices, and only together with "all areas"', async () => {
      const river = await guide.area('Tongariro', staff.id, squares(ROTORUA))
      const unrelated = await add({ ...FULL_DAY, areaId: river })
      const theirs = await addPriceEntry({ guideId: other.id, entry: FULL_DAY, actorId: staff.id })
      const before = [await state(), await other.prices()]
      for (const id of [unrelated, theirs]) {
        expect((await remove({ p_choice: 'all_areas', p_replace: [id] })).error?.code).toBe('P0002')
      }
      expect((await remove({ p_choice: 'history', p_replace: [everywhere] })).error?.code).toBe('22023')
      expect([await state(), await other.prices()]).toEqual(before)
    })
  })

  it('RED: a price pinned at the same moment is never left on a deleted area', async () => {
    await Promise.allSettled([remove(), ...Array.from({ length: 4 }, (_, i) => add({ ...FULL_DAY, name: `Day ${i}`, areaId: lake }))])
    const [area] = await areaRows()
    const live = await pinned()
    expect(area.deleted_at == null || live.length === 0).toBe(true)
  })

  it('RED: a failing audit write leaves the area and its prices as they were', async () => {
    await add({ ...FULL_DAY, areaId: lake })
    const before = await state()
    const repair = breakSavesOf(guide.id)
    try {
      const common = { p_guide_id: guide.id, p_id: lake, p_version: 1, p_actor: staff.id }
      const results = [
        await db.rpc('guide_area_create', { p_guide_id: guide.id, p_name: 'X', p_shape: squares(TAUPO), p_actor: staff.id }),
        await db.rpc('guide_area_rename', { ...common, p_name: 'X' }),
        await db.rpc('guide_area_reshape', { ...common, p_shape: squares(ROTORUA) }),
        await remove({ p_choice: 'all_areas' }),
        await remove({ p_choice: 'history' }),
      ]
      for (const { error } of results) expect(error?.message).toContain('audit_log is down')
      expect(await state()).toEqual(before)
    } finally {
      repair()
    }
  })

  it('removing the guide removes areas and prices together', async () => {
    const gone = await createTestGuide('FA-A.12 removed guide')
    const areaId = await gone.area('X', staff.id)
    await addPriceEntry({ guideId: gone.id, entry: { ...FULL_DAY, areaId }, actorId: staff.id })
    await gone.remove()
    expect(await areaRows(gone.id)).toEqual([])
  })
})

describe('RED: no session and no public key reaches the areas', () => {
  it.each(['public key', 'angler', 'guide', 'staff'] as const)('%s', async (who) => {
    const user = who === 'public key' ? null : await createRoleTestUser(who)
    try {
      const client = createAnonTestClient()
      if (user != null) {
        const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password })
        if (error != null) throw error
      }
      const before = await state()
      const shape = squares(TAUPO)
      const common = { p_guide_id: guide.id, p_id: lake, p_version: 1, p_actor: staff.id }
      const refused = [
        await client.from('guide_areas').select('*'),
        await client.from('guide_areas').insert({ guide_id: guide.id, name: 'X', shape }),
        await client.from('guide_areas').update({ name: 'X' }).eq('id', lake),
        await client.from('guide_areas').delete().eq('id', lake),
        await client.rpc('guide_area_create', { p_guide_id: guide.id, p_name: 'X', p_shape: shape, p_actor: staff.id }),
        await client.rpc('guide_area_rename', { ...common, p_name: 'X' }),
        await client.rpc('guide_area_reshape', { ...common, p_shape: shape }),
        await client.rpc('guide_area_delete', common),
        await client.rpc('guide_area_lock', common),
        await client.rpc('guide_area_require_current', { p_guide_id: guide.id, p_area_id: lake }),
      ]
      expect(refused.map(r => r.error?.code)).toEqual(Array(10).fill('42501'))
      expect(await state()).toEqual(before)
    } finally {
      await user?.remove()
    }
  })

  it('EXECUTE belongs to the service role alone, and RLS holds even with the privileges granted back', () => {
    const granted = localPsql(`select string_agg(distinct p.proname || ':' || r.rolname, ',' order by p.proname || ':' || r.rolname)
      from pg_proc p, pg_roles r
      where (p.proname like 'guide\\_area\\_%' or p.proname in ('guide_price_entry_check_area', 'guide_price_entry_propose'))
        and r.rolname in ('anon', 'authenticated', 'service_role') and has_function_privilege(r.oid, p.oid, 'EXECUTE')`)
    const names = granted.out.split(',')
    expect(names).toHaveLength(9)
    expect(names.every(n => n.endsWith(':service_role'))).toBe(true)
    for (const role of ['anon', 'authenticated']) {
      const seen = localPsql(`begin; grant all on public.guide_areas to ${role}; set local role ${role}; select count(*) from public.guide_areas; rollback`)
      expect(seen.out, role).toBe('0')
    }
  })
})

describe('the data layer', () => {
  const change = (version: number) => ({ guideId: guide.id, areaId: lake, version, actorId: staff.id })

  it('reads current areas by name, as GeoJSON, and writes with the person', async () => {
    const shape = squares(ROTORUA, TAUPO)
    const id = await addGuideArea({ guideId: guide.id, name: ' Bay of Plenty ', shape, actorId: staff.id })
    await renameGuideArea({ ...change(1), name: 'Taupō' })
    await reshapeGuideArea({ ...change(2), shape })
    expect(await readGuideAreas(guide.id)).toEqual([
      { id, name: 'Bay of Plenty', version: 1, shape }, { id: lake, name: 'Taupō', version: 3, shape },
    ])
    await deleteGuideArea({ ...change(3), pinned: [], choice: null })
    expect((await readGuideAreas(guide.id)).map(a => a.id)).toEqual([id])
    expect((await auditOf(lake)).map(a => a.changed_by)).toEqual(Array(4).fill(staff.id))
  })

  it('RED: says what is wrong, and nothing changes', async () => {
    await add({ ...FULL_DAY, areaId: lake })
    await add(FULL_DAY)
    const before = await state()
    const crossing = { type: 'MultiPolygon' as const, coordinates: [[[[0, 0], [2, 2], [2, 0], [0, 2], [0, 0]]]] as [number, number][][][] }
    const overlapping = squares(TAUPO, [TAUPO[0] + 0.1, TAUPO[1]])
    const common = { guideId: guide.id, actorId: staff.id }
    const ids = await pinned()
    const attempts: [string, () => Promise<unknown>][] = [
      ['name_taken', () => addGuideArea({ ...common, name: 'LAKE taupō', shape: squares(ROTORUA) })],
      ['bad_shape', () => addGuideArea({ ...common, name: 'X', shape: crossing })],
      ['bad_shape', () => reshapeGuideArea({ ...change(1), shape: overlapping })],
      ['already_decided', () => renameGuideArea({ ...change(7), name: 'X' })],
      ['not_found', () => renameGuideArea({ ...change(1), guideId: other.id, name: 'X' })],
      ['in_use', () => deleteGuideArea({ ...change(1), pinned: ids, choice: null })],
      ['clash', () => deleteGuideArea({ ...change(1), pinned: ids, choice: 'all_areas' })],
    ]
    for (const [code, attempt] of attempts) await expect(attempt(), code).rejects.toMatchObject({ code })
    expect(await state()).toEqual(before)
  })
})
