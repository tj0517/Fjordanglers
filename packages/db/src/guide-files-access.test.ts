/**
 * FA-A.16 — the private bucket `guide-files`, the table `guide_files` and its functions
 * (migration 20261221120000_fa_a16_guide_files.sql).
 *
 * Two levels. Through the storage API itself (skipped where the stack runs without storage-api, as in CI), with the keys a browser holds: the anon key, an angler,
 * a `guide` signed in as another guide, and — the control — staff and admin, who may read and write.
 * Then the policies with psql, the way the precedent of message-attachments does: a permissive policy
 * added later still lets nobody but staff in. And the writes: audit row with the person, the folder
 * check, and the agreement proof that follows the file.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { createAnonTestClient } from './testing/anon-client'
import { storageUp } from './testing/archive-storage'
import { createTestGuide, localPsql } from './testing/guide-facts'
import { createRoleTestUser, type RoleTestUser } from './testing/role-user'
import { seedSessionClient } from './testing/seed-session'
import { createServiceClient } from './server'

const BUCKET = 'guide-files'
const PDF = new Blob(['%PDF-1.4 fa-a16 test'], { type: 'application/pdf' })

type Guide = Awaited<ReturnType<typeof createTestGuide>>
let jan: Guide
let other: Guide
let guideLogin: RoleTestUser
let guideClient: SupabaseClient<Database>
let staffId: string
let filePath: string

async function signIn(user: RoleTestUser): Promise<SupabaseClient<Database>> {
  const client = createAnonTestClient()
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password })
  if (error != null) throw new Error(error.message)
  return client
}

beforeAll(async () => {
  jan = await createTestGuide('FA-A.16 Jan')
  other = await createTestGuide('FA-A.16 Other')
  guideLogin = await createRoleTestUser('guide')
  const { error: linkError } = await createServiceClient().from('guides').update({ user_id: guideLogin.id }).eq('id', other.id)
  if (linkError != null) throw new Error(linkError.message)
  guideClient = await signIn(guideLogin)
  staffId = localPsql(`select id from auth.users where email = 'staff@seed.test'`).out

  filePath = `${jan.id}/test-umowa_jan.pdf`
  if (!storageUp) return
  const { error } = await createServiceClient().storage.from(BUCKET).upload(filePath, PDF, { contentType: 'application/pdf' })
  if (error != null) throw new Error(error.message)
})

afterAll(async () => {
  const svc = createServiceClient()
  const { data } = storageUp ? await svc.storage.from(BUCKET).list(jan.id) : { data: null }
  if (data != null && data.length > 0) await svc.storage.from(BUCKET).remove(data.map(o => `${jan.id}/${o.name}`))
  localPsql(`delete from public.audit_log where table_name = 'guide_files' and coalesce(new_data, old_data)->>'guide_id' in ('${jan.id}', '${other.id}');`)
  await svc.from('guides').update({ user_id: null }).eq('id', other.id)
  await guideLogin.remove()
  await jan.remove()
  await other.remove()
})

describe('the bucket guide-files', () => {
  it('is private, takes 25 MiB a file and only PDF, JPG, PNG, HEIC, WEBP, DOCX, XLSX', () => {
    const r = localPsql(`select public::text || ' ' || file_size_limit || ' ' || array_to_string(allowed_mime_types, ',') from storage.buckets where id = '${BUCKET}'`)
    expect(r.err).toBe('')
    expect(r.out).toBe([
      'false 26214400 application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/webp',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ].join(','))
  })

  it.skipIf(!storageUp).each(['staff', 'admin'] as const)('the control: %s lists, downloads and uploads through the storage API', async (who) => {
    const client = await seedSessionClient(who)
    const listed = await client.storage.from(BUCKET).list(jan.id)
    expect(listed.error).toBeNull()
    expect(listed.data?.map(o => o.name)).toContain('test-umowa_jan.pdf')
    const downloaded = await client.storage.from(BUCKET).download(filePath)
    expect(downloaded.error).toBeNull()
    const put = await client.storage.from(BUCKET).upload(`${jan.id}/test-${who}.pdf`, PDF, { contentType: 'application/pdf' })
    expect(put.error).toBeNull()
  })

  const strangers = {
    'the anon key':                          async () => createAnonTestClient(),
    'an angler':                             async () => seedSessionClient('angler'),
    'a guide signed in as another guide':    async () => guideClient,
  }

  it.skipIf(!storageUp).each(Object.keys(strangers))('RED: %s cannot list, download or upload', async (who) => {
    const client = await strangers[who as keyof typeof strangers]()
    const listed = await client.storage.from(BUCKET).list(jan.id)
    expect(listed.data ?? []).toEqual([])
    const downloaded = await client.storage.from(BUCKET).download(filePath)
    expect(downloaded.data).toBeNull()
    expect(downloaded.error).not.toBeNull()
    const signed = await client.storage.from(BUCKET).createSignedUrl(filePath, 60)
    expect(signed.data).toBeNull()
    const put = await client.storage.from(BUCKET).upload(`${jan.id}/test-intruder.pdf`, PDF, { contentType: 'application/pdf' })
    expect(put.error).not.toBeNull()
    const own = await client.storage.from(BUCKET).upload(`${other.id}/test-intruder.pdf`, PDF, { contentType: 'application/pdf' })
    expect(own.error).not.toBeNull()
  })

  it.skipIf(!storageUp)('RED: a type outside the list and a file over 25 MiB are refused by the bucket itself', async () => {
    const svc = createServiceClient()
    const exe = await svc.storage.from(BUCKET).upload(`${jan.id}/test-x.html`, new Blob(['<p>'], { type: 'text/html' }), { contentType: 'text/html' })
    expect(exe.error).not.toBeNull()
    const big = await svc.storage.from(BUCKET).upload(`${jan.id}/test-big.pdf`, new Blob([new Uint8Array(26214401)], { type: 'application/pdf' }), { contentType: 'application/pdf' })
    expect(big.error).not.toBeNull()
  })
})

describe('the policies on storage.objects for guide-files', () => {
  const FILE = `insert into storage.objects (bucket_id, name) values ('${BUCKET}', 'fa-a16-test/plan.pdf');`
  const COUNT = `select count(*) from storage.objects where bucket_id = '${BUCKET}' and name like 'fa-a16-test/%'`
  const OPEN = `create policy "fa-a16-test: everything" on storage.objects for all to anon, authenticated using (true) with check (true);`
  const become = (who: 'anon' | 'angler' | 'guide' | 'staff') => {
    if (who === 'anon') return `set local role anon;`
    const id = who === 'guide' ? `'${guideLogin.id}'` : `(select id from auth.users where email = '${who}@seed.test')`
    return `select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', ${id})::text, true);
            set local role authenticated;`
  }
  function run(statements: string) {
    let result = localPsql(`begin; ${statements} rollback;`)
    for (let attempt = 1; attempt < 4 && result.err.includes('40P01'); attempt++) result = localPsql(`begin; ${statements} rollback;`)
    return result
  }
  const last = (out: string) => out.split('\n').at(-1)

  it('the control: staff sees the file', () => {
    const r = run(`${FILE} ${become('staff')} ${COUNT};`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('1')
  })

  // The new policies must not break the other buckets: anon still reads a public one without an error.
  // A bucket of its own, readable as guide-photos is: guide-photos comes from config.toml, which the
  // storage API applies on start, and CI runs the database without it. Filtered by name only: with
  // a bucket_id constant Postgres folds the guide-files policies away and never calls is_panel_staff().
  const OTHER = `insert into storage.buckets (id, name, public) values ('fa-a16-other', 'fa-a16-other', true);
    create policy "fa-a16 control read" on storage.objects for select to anon, authenticated using (bucket_id = 'fa-a16-other');
    insert into storage.objects (bucket_id, name) values ('fa-a16-other', 'fa-a16-test/p.txt');`
  it.each(['anon', 'angler'] as const)('the control: %s still reads another bucket without an error', (who) => {
    const r = run(`${OTHER} ${become(who)} select count(*) from storage.objects where name = 'fa-a16-test/p.txt';`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('1')
  })

  it.each(['anon', 'angler', 'guide'] as const)('RED: a permissive policy added later still does not let %s in', (who) => {
    const seen = run(`${FILE} ${OPEN} ${become(who)} ${COUNT};`)
    expect(seen.err).toBe('')
    expect(last(seen.out)).toBe('0')
    const put = run(`${OPEN} ${become(who)} insert into storage.objects (bucket_id, name) values ('${BUCKET}', 'fa-a16-test/two.pdf');`)
    expect(put.ok).toBe(false)
    expect(put.err).toContain('row-level security policy')
  })
})

describe('the table guide_files and its functions', () => {
  it.each(['anon', 'authenticated'])('RED: %s has no privilege on the table or the functions', (role) => {
    const read = localPsql(`begin; set local role ${role}; select count(*) from public.guide_files; rollback;`)
    expect(read.ok).toBe(false)
    expect(read.err).toContain('permission denied')
    for (const call of [
      `public.guide_file_add('${jan.id}', '${jan.id}/x.pdf', 'x.pdf', 'application/pdf', 1, '${staffId}')`,
      `public.guide_file_delete('${jan.id}', gen_random_uuid(), '${staffId}')`,
      `public.guide_file_set_proof('${jan.id}', gen_random_uuid(), '${staffId}')`,
      `public.guide_photo_add('${jan.id}', 'x', '${staffId}')`,
      `public.guide_photo_delete('${jan.id}', gen_random_uuid(), '${staffId}')`,
    ]) {
      const r = localPsql(`begin; set local role ${role}; select ${call}; rollback;`)
      expect(r.ok, call).toBe(false)
      expect(r.err).toContain('permission denied')
    }
  })

  it.each([
    ['another guide\'s folder', () => `${other.id}/x.pdf`],
    ['a sub-folder',            () => `${jan.id}/a/x.pdf`],
    ['a climb out',             () => `${jan.id}/..x.pdf`],
  ])('RED: a path into %s is refused', async (_case, path) => {
    const { error } = await createServiceClient().rpc('guide_file_add', {
      p_guide_id: jan.id, p_path: path(), p_name: 'x.pdf', p_mime_type: 'application/pdf', p_size_bytes: 1, p_actor: staffId,
    })
    expect(error?.code).toBe('23514')
  })

  it('a file and its proof: added with the person, chosen as the proof, deleted — the proof is emptied in the same transaction', async () => {
    const svc = createServiceClient()
    const add = await svc.rpc('guide_file_add', {
      p_guide_id: jan.id, p_path: filePath, p_name: 'umowa_jan.pdf', p_mime_type: 'application/pdf', p_size_bytes: 20, p_actor: staffId,
    })
    expect(add.error).toBeNull()
    const fileId = add.data!

    const proof = await svc.rpc('guide_file_set_proof', { p_guide_id: jan.id, p_file_id: fileId, p_actor: staffId })
    expect(proof.error).toBeNull()
    expect((await jan.fields()).agreement_proof.confirmed?.value).toBe(filePath)

    const del = await svc.rpc('guide_file_delete', { p_guide_id: jan.id, p_file_id: fileId, p_actor: staffId })
    expect(del.error).toBeNull()
    expect(del.data).toBe(filePath)
    const fields = await jan.fields()
    expect(fields.agreement_proof.confirmed).toBeNull()
    expect(fields.agreement_proof.history.map(v => v.value)).toEqual([filePath])

    const audit = localPsql(`select operation || ' ' || changed_by from public.audit_log where table_name = 'guide_files' and record_id = '${fileId}' order by changed_at, operation desc`)
    expect(audit.out.split('\n')).toEqual([`INSERT ${staffId}`, `DELETE ${staffId}`])
  })

  it('RED: a file of another guide cannot be chosen as the proof or deleted through this guide', async () => {
    const svc = createServiceClient()
    const add = await svc.rpc('guide_file_add', {
      p_guide_id: other.id, p_path: `${other.id}/theirs.pdf`, p_name: 'theirs.pdf', p_mime_type: 'application/pdf', p_size_bytes: 1, p_actor: staffId,
    })
    expect(add.error).toBeNull()
    const proof = await svc.rpc('guide_file_set_proof', { p_guide_id: jan.id, p_file_id: add.data!, p_actor: staffId })
    expect(proof.error?.code).toBe('P0002')
    const del = await svc.rpc('guide_file_delete', { p_guide_id: jan.id, p_file_id: add.data!, p_actor: staffId })
    expect(del.error?.code).toBe('P0002')
  })
})
