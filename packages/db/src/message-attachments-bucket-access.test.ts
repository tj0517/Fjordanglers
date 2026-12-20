/**
 * FA-7.19 — the bucket `message-attachments` (migration 20261220120200_fa_7_19_message_attachments_bucket.sql).
 *
 * The files FA attaches to a mail are reached only through signed URLs the server issues after its
 * own check; the browser keys have no way in. Checked where the storage API itself is checked — the
 * policies on storage.objects — with psql: one transaction per case, rolled back, the role and its
 * JWT claims set the way the API sets them. A file put there by the owner is the control: it exists,
 * and the roles still see nothing.
 */
import { describe, expect, it } from 'vitest'
import { localPsql } from './testing/guide-facts'

const BUCKET = 'message-attachments'
const FILE = `insert into storage.objects (bucket_id, name) values ('${BUCKET}', 'fa-7-19-test/one/plan.pdf');`
// Only this test's own file: other tests, and the running app, keep files in the bucket too.
const COUNT = `select count(*) from storage.objects where bucket_id = '${BUCKET}' and name like 'fa-7-19-test/%'`

type Caller = 'anon' | 'angler' | 'staff' | 'admin'
const CALLERS: Caller[] = ['anon', 'angler', 'staff', 'admin']

/** `set local role`, with the claims PostgREST and the storage API would set for a seed account. */
function become(caller: Caller): string {
  if (caller === 'anon') return `set local role anon;`
  return `select set_config('request.jwt.claims',
            json_build_object('role', 'authenticated', 'sub', (select id from auth.users where email = '${caller}@seed.test'))::text, true);
          set local role authenticated;`
}

/**
 * One rolled-back transaction. The cases that create a policy lock storage.objects against every
 * other test writing a file at the same moment, and Postgres ends one of the two with a deadlock
 * (40P01); that says nothing about the bucket, so the case is run again.
 */
function run(statements: string) {
  let result = localPsql(`begin; ${statements} rollback;`)
  for (let attempt = 1; attempt < 4 && result.err.includes('40P01'); attempt++) {
    result = localPsql(`begin; ${statements} rollback;`)
  }
  return result
}
const last = (out: string) => out.split('\n').at(-1)

describe('the bucket message-attachments', () => {
  it('is private, takes 25 MiB a file and only the types a reply may carry', () => {
    const r = localPsql(`select public::text || ' ' || file_size_limit || ' ' || array_to_string(allowed_mime_types, ',') from storage.buckets where id = '${BUCKET}'`)
    expect(r.err).toBe('')
    expect(r.out).toBe([
      'false 26214400 application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/webp',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ].join(','))
  })

  it('the control: the file is there for the owner', () => {
    const r = run(`${FILE} ${COUNT};`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('1')
  })

  it.each(CALLERS)('RED: %s does not see a file in it', (caller) => {
    const r = run(`${FILE} ${become(caller)} ${COUNT};`)
    expect(r.err).toBe('')
    expect(last(r.out)).toBe('0')
  })

  it.each(CALLERS)('RED: %s cannot put a file in it', (caller) => {
    const r = run(`${become(caller)} insert into storage.objects (bucket_id, name) values ('${BUCKET}', 'fa-7-19-test/two/photo.jpg');`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain('row-level security policy')
  })

  // Newer storage versions also refuse any direct DELETE with a trigger of their own; what counts here
  // is the outcome, so the attempt may fail either way: the file is still there, under its name.
  it.each(CALLERS)('RED: %s cannot change or remove a file in it', (caller) => {
    const r = run(`${FILE} ${become(caller)}
      with changed as (update storage.objects set name = 'fa-7-19-test/one/other.pdf' where bucket_id = '${BUCKET}' returning 1)
      select count(*) from changed;
      do $do$ begin delete from storage.objects where bucket_id = '${BUCKET}'; exception when others then null; end $do$;
      reset role; select count(*) || ' ' || string_agg(name, ',') from storage.objects where bucket_id = '${BUCKET}' and name like 'fa-7-19-test/%';`)
    expect(r.err).toBe('')
    expect(r.out.split('\n').slice(-2)).toEqual(['0', '1 fa-7-19-test/one/plan.pdf'])
  })

  it.each(CALLERS)('RED: a permissive policy added later still does not let %s in', (caller) => {
    const open = `create policy "fa-7-19-test: everything" on storage.objects for all to anon, authenticated using (true) with check (true);`
    const seen = run(`${FILE} ${open} ${become(caller)} ${COUNT};`)
    expect(seen.err).toBe('')
    expect(last(seen.out)).toBe('0')

    const put = run(`${open} ${become(caller)} insert into storage.objects (bucket_id, name) values ('${BUCKET}', 'fa-7-19-test/two/photo.jpg');`)
    expect(put.ok).toBe(false)
    expect(put.err).toContain('row-level security policy')
  })
})
