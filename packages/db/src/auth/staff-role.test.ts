/**
 * FA-A.04 — the role `staff`, against the real local database: which guards let it in, what it can
 * read and write with the publishable key, and whose id its writes carry.
 *
 * The only fake is ../server's createClient(): it reads cookies, so here it returns a real client
 * holding a real session (or a stub, for the two states a real session cannot be in). Own rows with
 * fixed ids, made and removed through psql; the seed's active page is only read.
 */
import { spawnSync } from 'node:child_process'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ session: null as unknown }))
vi.mock('../server', async (original) => ({
  ...(await original<typeof import('../server')>()),
  createClient: async () => h.session,
}))

import { createServiceClient } from '../server'
import { confirmGuideField, proposeGuideField } from '../guides/fields'
import { createAnonTestClient, type AnonTestClient } from '../testing/anon-client'
import { createRoleTestUser, type RoleTestUser } from '../testing/role-user'
import { UnauthorizedError, requireAdmin, requireOwner, requireStaff } from './guards'

const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54422/postgres'
const ID = 'a4000000-0000-4000-8000-000000000001' // one id for every fixture row: the tables differ
const SLUG = 'fa-a04-draft'

function sql(statements: string): string {
  const r = spawnSync('psql', [PG_URL, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-c', statements], { encoding: 'utf8' })
  if (r.error != null) throw new Error(`psql could not be started (${r.error.message})`)
  if (r.status !== 0) throw new Error(r.stderr)
  return r.stdout.trim()
}

const CLEANUP = `
  delete from public.experience_pages where id = '${ID}';
  delete from public.agent_knowledge where id = '${ID}';
  delete from public.guide_intake_forms where id = '${ID}';
  delete from public.inquiries where id = '${ID}';
  delete from public.audit_log where new_data->>'guide_id' = '${ID}' or old_data->>'guide_id' = '${ID}';
  delete from public.guides where id = '${ID}';
  delete from public.audit_log where table_name in ('guides', 'guide_images') and record_id = '${ID}';`

const FIXTURES = `
  insert into public.guides (id, full_name, country) values ('${ID}', 'FA-A.04 test guide', 'Iceland');
  insert into public.guide_images (id, guide_id, url) values ('${ID}', '${ID}', 'https://example.com/a04.jpg');
  insert into public.experience_pages (id, experience_name, slug, country, status) values ('${ID}', 'FA-A.04 draft', '${SLUG}', 'Iceland', 'draft');
  insert into public.experience_guides (experience_id, guide_id, role) values ('${ID}', '${ID}', 'primary') on conflict do nothing;
  insert into public.experience_prices (id, experience_id, days, anglers, guide_price_cents, currency) values ('${ID}', '${ID}', 1, 1, 10000, 'EUR');
  insert into public.experience_slug_aliases (slug, experience_id) values ('${SLUG}-old', '${ID}');
  insert into public.agent_knowledge (id, kind, title, body, guide_id) values ('${ID}', 'guide', 'FA-A.04', 'test', '${ID}');
  insert into public.guide_intake_forms (id, title, token) values ('${ID}', 'FA-A.04', 'fa-a04-form');
  insert into public.guide_intake_responses (id, form_id, respondent_name, respondent_email) values ('${ID}', '${ID}', 'Test', 'a04@example.test');
  insert into public.inquiries (id, angler_name, angler_email) values ('${ID}', 'FA-A.04 test', 'a04@example.test');
  insert into public.messages (id, inquiry_id, channel, direction, counterpart, body, status) values ('${ID}', '${ID}', 'email', 'inbound', 'angler', 'test', 'received');
  insert into public.offers (id, inquiry_id) values ('${ID}', '${ID}');
  insert into public.offer_options (id, offer_id, label, price_cents, currency) values ('${ID}', '${ID}', 'test', 10000, 'EUR');`

type Role = 'admin' | 'staff' | 'angler' | 'guide'
const ROLES: Role[] = ['admin', 'staff', 'angler', 'guide']
const users = new Map<Role, RoleTestUser>()
const clients = new Map<Role, AnonTestClient>()
let activePage = ''

function of<T>(map: Map<Role, T>, role: Role): T {
  const value = map.get(role)
  if (value == null) throw new Error(`no ${role} set up`)
  return value
}
const as = (role: Role) => of(clients, role)
const idOf = (role: Role) => of(users, role).id

beforeAll(async () => {
  sql(CLEANUP)
  sql(FIXTURES) // one -c is one transaction, which the offers/options trigger needs
  activePage = sql(`select e.id from public.experience_pages e
    where e.status = 'active' and exists (select 1 from public.experience_guides g where g.experience_id = e.id)
      and exists (select 1 from public.experience_prices p where p.experience_id = e.id) order by e.slug limit 1`)
  for (const role of ROLES) {
    const user = await createRoleTestUser(role)
    users.set(role, user)
    const client = createAnonTestClient()
    const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password })
    if (error != null) throw error
    clients.set(role, client)
  }
})
afterAll(async () => {
  for (const user of users.values()) await user.remove()
  sql(CLEANUP)
})
beforeEach(() => { h.session = null })

const GUARDS = { requireStaff, requireOwner, requireAdmin }

describe('guards', () => {
  const allowed: Record<keyof typeof GUARDS, Role[]> = {
    requireStaff: ['admin', 'staff'],
    requireOwner: ['admin'],
    requireAdmin: ['admin'],
  }
  const cases = (['requireStaff', 'requireOwner', 'requireAdmin'] as const)
    .flatMap(guard => ROLES.map(role => ({ guard, role, pass: allowed[guard].includes(role) })))

  it.each(cases)('$guard() with the role $role → passes: $pass', async ({ guard, role, pass }) => {
    h.session = as(role)
    if (pass) await expect(GUARDS[guard]()).resolves.toMatchObject({ userId: idOf(role) })
    else await expect(GUARDS[guard]()).rejects.toBeInstanceOf(UnauthorizedError)
  })

  const stub = (user: { id: string } | null, answer: unknown) => {
    const query = { select: () => query, eq: () => query, single: async () => answer }
    return { auth: { getUser: async () => ({ data: { user } }) }, from: () => query }
  }
  const refused: [string, () => unknown][] = [
    ['no session', () => createAnonTestClient()],
    ['a role nobody knows', () => stub({ id: ID }, { data: { role: 'owner' }, error: null })],
    ['a failed role read', () => stub({ id: ID }, { data: null, error: { message: 'timeout' } })],
  ]
  it.each(refused)('%s → every guard refuses', async (_what, session) => {
    h.session = session()
    for (const guard of Object.values(GUARDS)) await expect(guard()).rejects.toBeInstanceOf(UnauthorizedError)
  })
})

type Result = PromiseLike<{ data: unknown[] | null; error: { code: string } | null }>
const rows = async (query: Result) => (await query).data?.length ?? 0
/** The error code, or how many rows came back: a write that RLS filters out is "0 rows", not an error. */
const outcome = async (query: Result) => {
  const { data, error } = await query
  return error?.code ?? `${data?.length ?? 0} rows`
}

describe('staff with the publishable key', () => {
  const ADMIN_ONLY: [string, (c: AnonTestClient) => Result][] = [
    ['agent_knowledge', c => c.from('agent_knowledge').select('id')],
    ['guide_intake_forms', c => c.from('guide_intake_forms').select('id')],
    ['guide_intake_responses', c => c.from('guide_intake_responses').select('id')],
    ['messages', c => c.from('messages').select('id')],
    ['offers', c => c.from('offers').select('id')],
    ['offer_options', c => c.from('offer_options').select('id')],
  ]
  it.each(ADMIN_ONLY)('RED: reads nothing from %s; admin does', async (table, read) => {
    const seen = { staff: await rows(read(as('staff'))), admin: await rows(read(as('admin'))) }
    console.info(`${table}: staff ${seen.staff} rows, admin ${seen.admin}`)
    expect(seen.staff).toBe(0)
    expect(seen.admin).toBeGreaterThanOrEqual(1)
  })

  const FILTERED = { update: '0 rows', delete: '0 rows', insert: '42501' }
  // Also public: rows of the test guide, of a draft page and of a live one.
  const PUBLIC: {
    table: string
    read: (c: AnonTestClient) => Result
    update: (c: AnonTestClient) => Result
    remove: (c: AnonTestClient) => Result
    insert: (c: AnonTestClient) => Result
    staffWrites: { update: string; delete: string; insert: string }
    adminUpdate: string
  }[] = [
    {
      table: 'guides',
      read: c => c.from('guides').select('id').eq('id', ID),
      update: c => c.from('guides').update({ city: 'changed' }).eq('id', ID).select('id'),
      remove: c => c.from('guides').delete().eq('id', ID).select('id'),
      insert: c => c.from('guides').insert({ full_name: 'FA-A.04 sneaky', country: 'Iceland' }).select('id'),
      // No signed-in account may write `guides` directly, the admin included: the grant was taken away.
      staffWrites: { update: '42501', delete: '42501', insert: '42501' },
      adminUpdate: '42501',
    },
    {
      table: 'guide_images',
      read: c => c.from('guide_images').select('id').eq('guide_id', ID),
      update: c => c.from('guide_images').update({ sort_order: 7 }).eq('guide_id', ID).select('id'),
      remove: c => c.from('guide_images').delete().eq('guide_id', ID).select('id'),
      insert: c => c.from('guide_images').insert({ guide_id: ID, url: 'https://example.com/sneaky.jpg' }).select('id'),
      staffWrites: FILTERED,
      adminUpdate: '1 rows',
    },
    {
      table: 'experience_guides',
      read: c => c.from('experience_guides').select('guide_id').in('experience_id', [ID, activePage]),
      update: c => c.from('experience_guides').update({ sort_order: 7 }).eq('experience_id', ID).select('guide_id'),
      remove: c => c.from('experience_guides').delete().eq('experience_id', ID).select('guide_id'),
      insert: c => c.from('experience_guides').insert({ experience_id: activePage, guide_id: ID, role: 'backup' }).select('guide_id'),
      staffWrites: FILTERED,
      adminUpdate: '42501', // past RLS, then its sync trigger may not write `experience_pages`
    },
    {
      table: 'experience_prices',
      read: c => c.from('experience_prices').select('id').in('experience_id', [ID, activePage]),
      update: c => c.from('experience_prices').update({ guide_price_cents: 1 }).eq('experience_id', ID).select('id'),
      remove: c => c.from('experience_prices').delete().eq('experience_id', ID).select('id'),
      insert: c => c.from('experience_prices').insert({ experience_id: activePage, days: 9, anglers: 9, guide_price_cents: 1, currency: 'EUR' }).select('id'),
      staffWrites: FILTERED,
      adminUpdate: '1 rows',
    },
    {
      table: 'experience_slug_aliases',
      read: c => c.from('experience_slug_aliases').select('slug').eq('experience_id', ID),
      update: c => c.from('experience_slug_aliases').update({ slug: `${SLUG}-old` }).eq('experience_id', ID).select('slug'),
      remove: c => c.from('experience_slug_aliases').delete().eq('experience_id', ID).select('slug'),
      insert: c => c.from('experience_slug_aliases').insert({ slug: `${SLUG}-sneaky`, experience_id: activePage }).select('slug'),
      staffWrites: FILTERED,
      adminUpdate: '1 rows',
    },
  ]
  it.each(PUBLIC)('RED: $table — reads what an angler reads, changes 0 rows', async ({ table, read, update, remove, insert, staffWrites, adminUpdate }) => {
    const [staff, angler, admin] = [await read(as('staff')), await read(as('angler')), await read(as('admin'))]
    expect(staff.error).toBeNull()
    expect(staff.data).toEqual(angler.data)

    const writes = { update: await outcome(update(as('staff'))), delete: await outcome(remove(as('staff'))), insert: await outcome(insert(as('staff'))) }
    const adminUpdated = await outcome(update(as('admin')))
    console.info(`${table}: reads staff ${staff.data?.length} = angler ${angler.data?.length}, admin ${admin.data?.length}; staff writes ${JSON.stringify(writes)}, admin update ${adminUpdated}`)
    expect(writes).toEqual(staffWrites)
    expect(adminUpdated).toBe(adminUpdate)
    expect(await rows(read(as('admin')))).toBe(admin.data?.length)
  })

  it('RED: cannot change its own role (42501)', async () => {
    const { error } = await as('staff').from('profiles').update({ role: 'admin' }).eq('id', idOf('staff'))
    console.info(`own role: ${error?.code} ${error?.message}`)
    expect(error?.code).toBe('42501')
    expect(sql(`select role from public.profiles where id = '${idOf('staff')}'`)).toBe('staff')
  })
})

it('a write made from a staff session carries that person\'s id', async () => {
  h.session = as('staff')
  const proposal = await proposeGuideField({
    guideId: ID, key: 'base', value: 'Akureyri', source: { kind: 'conversation', ref: 'whatsapp:a04', quote: 'from Akureyri' }, actorId: null,
  })
  if (proposal == null) throw new Error('expected a new proposal')

  const { userId } = await requireStaff()
  const confirmed = await confirmGuideField(proposal, userId)

  const { data } = await createServiceClient().from('audit_log').select('operation, changed_by').eq('record_id', confirmed).not('changed_by', 'is', null)
  expect(data).toEqual([{ operation: expect.any(String), changed_by: idOf('staff') }])
  expect(idOf('staff')).not.toBe(idOf('admin'))
})
