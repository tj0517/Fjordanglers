/**
 * FA-A.16 — the public bucket `guide-photos` takes writes only from the team
 * (migration 20261221170000_fa_a16_guide_photos_policies.sql).
 *
 * Before it, three permissive policies let any signed-in account put or overwrite objects there. Two
 * levels, as in guide-files-access.test.ts: the storage API with the keys a browser holds (skipped where
 * the stack runs without storage-api, as in CI), and the policies themselves with psql. An angler and a
 * guide signed in as another guide can neither upload nor overwrite; admin (the old panel) still
 * uploads, and everyone still reads.
 *
 * Overwriting needs a SELECT policy as well (UPDATE and upsert read the row), and this bucket has none:
 * served through public URLs. So no session could overwrite even with the old UPDATE policy; the
 * overwrite cases guard that it stays so. The hole the migration closes is the upload.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createAnonTestClient } from './testing/anon-client'
import { storageUp } from './testing/archive-storage'
import { createTestGuide, localPsql } from './testing/guide-facts'
import { createRoleTestUser, type RoleTestUser } from './testing/role-user'
import { createServiceClient } from './server'

const BUCKET = 'guide-photos'
const JPG = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], { type: 'image/jpeg' })
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const ADMIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026' }

type Guide = Awaited<ReturnType<typeof createTestGuide>>
let jan: Guide
let other: Guide
let guideLogin: RoleTestUser
let photoPath: string

async function signIn(user: { email: string; password: string }): Promise<SupabaseClient<Database>> {
  const client = createAnonTestClient()
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password })
  if (error != null) throw new Error(error.message)
  return client
}

beforeAll(async () => {
  jan = await createTestGuide('FA-A.16 photos Jan')
  other = await createTestGuide('FA-A.16 photos Other')
  guideLogin = await createRoleTestUser('guide')
  const { error: linkError } = await createServiceClient().from('guides').update({ user_id: guideLogin.id }).eq('id', other.id)
  if (linkError != null) throw new Error(linkError.message)
  photoPath = `${jan.id}/fa-a16-river.jpg`
  if (!storageUp) return
  const { error } = await createServiceClient().storage.from(BUCKET).upload(photoPath, JPG, { contentType: 'image/jpeg' })
  if (error != null) throw new Error(error.message)
})

afterAll(async () => {
  const svc = createServiceClient()
  for (const folder of storageUp ? [jan.id, other.id] : []) {
    const { data } = await svc.storage.from(BUCKET).list(folder)
    if (data != null && data.length > 0) await svc.storage.from(BUCKET).remove(data.map(o => `${folder}/${o.name}`))
  }
  await svc.from('guides').update({ user_id: null }).eq('id', other.id)
  await guideLogin.remove()
  await jan.remove()
  await other.remove()
})

describe('through the storage API', () => {
  const strangers = {
    'an angler': () => signIn(ANGLER),
    'a guide signed in as another guide': () => signIn(guideLogin),
  }

  it.skipIf(!storageUp).each(Object.keys(strangers))('RED: %s can neither upload nor overwrite; reading still works', async (who) => {
    const client = await strangers[who as keyof typeof strangers]()
    const into = client.storage.from(BUCKET)
    expect((await into.upload(`${jan.id}/fa-a16-new.jpg`, JPG, { contentType: 'image/jpeg' })).error).not.toBeNull()
    expect((await into.upload(`${other.id}/fa-a16-new.jpg`, JPG, { contentType: 'image/jpeg' })).error).not.toBeNull()
    expect((await into.upload(photoPath, JPG, { contentType: 'image/jpeg', upsert: true })).error).not.toBeNull()
    expect((await into.update(photoPath, JPG, { contentType: 'image/jpeg' })).error).not.toBeNull()
    const { data } = await createServiceClient().storage.from(BUCKET).list(jan.id)
    expect(data?.map(o => o.name)).toEqual(['fa-a16-river.jpg'])
    expect((await fetch(into.getPublicUrl(photoPath).data.publicUrl)).status).toBe(200)
  })

  it.skipIf(!storageUp)('the control: admin (the old panel) still uploads, as it does: upsert false', async () => {
    const into = (await signIn(ADMIN)).storage.from(BUCKET)
    expect((await into.upload(`${jan.id}/fa-a16-admin.jpg`, JPG, { contentType: 'image/jpeg', upsert: false })).error).toBeNull()
  })
})

describe('the policies on storage.objects for guide-photos', () => {
  // CI runs without the storage API, which makes this bucket from config.toml: here it is made in the
  // rolled-back transaction when it is not there.
  const SETUP = `insert into storage.buckets (id, name, public) values ('${BUCKET}', '${BUCKET}', true) on conflict (id) do nothing;
    insert into storage.objects (bucket_id, name) values ('${BUCKET}', 'fa-a16-test/old.jpg');`
  const become = (who: 'angler' | 'guide' | 'admin') => {
    const id = who === 'guide' ? `'${guideLogin.id}'` : `(select id from auth.users where email = '${who}@seed.test')`
    return `select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', ${id})::text, true);
            set local role authenticated;`
  }
  function run(statements: string) {
    let result = localPsql(`begin; ${SETUP} ${statements} rollback;`)
    for (let attempt = 1; attempt < 4 && result.err.includes('40P01'); attempt++) result = localPsql(`begin; ${SETUP} ${statements} rollback;`)
    return result
  }
  const last = (out: string) => out.split('\n').at(-1)
  const insertInto = (folder: () => string) => `insert into storage.objects (bucket_id, name) values ('${BUCKET}', '${folder()}/fa-a16-psql-new.jpg');`
  const overwrite = `with changed as (update storage.objects set metadata = '{"overwritten": true}'::jsonb
    where bucket_id = '${BUCKET}' and name = 'fa-a16-test/old.jpg' returning 1) select count(*) from changed;`

  it.each(['angler', 'guide'] as const)('RED: %s cannot put an object into a guide\'s folder', (who) => {
    for (const folder of [() => jan.id, () => other.id]) {
      const r = run(`${become(who)} ${insertInto(folder)}`)
      expect(r.err).toContain('row-level security')
    }
  })

  it.each(['angler', 'guide'] as const)('RED: %s cannot overwrite an object that is there', (who) => {
    const r = run(`${become(who)} ${overwrite}`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('0')
  })

  it('the control: admin puts an object', () => {
    const put = run(`${become('admin')} ${insertInto(() => jan.id)} select 'put';`)
    expect(put.err).toBe('')
    expect(last(put.out)).toBe('put')
  })

  it('the loose policies are gone; the admin and owner ones stay', () => {
    const r = localPsql(`select string_agg(policyname, ' | ' order by policyname) from pg_policies
      where schemaname = 'storage' and tablename = 'objects' and cmd in ('INSERT', 'UPDATE')
        and (coalesce(qual, '') || coalesce(with_check, '')) like '%guide-photos%'`)
    expect(r.err).toBe('')
    expect(r.out).toBe('Admin updates guide photos | Admin uploads guide photos | File owner updates own guide photos')
  })
})
