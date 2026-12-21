/**
 * FA-A.15 — `guide_fact_runs` is server-only: no session (anonymous, a guide, an admin) reads it,
 * writes it or calls its two functions. The service key does, and each function writes `audit_log`.
 * Same stack and account rules as inquiry-ai-summaries-access.test.ts; rows under the `fa15-` prefix.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../database.types'

type Db = SupabaseClient<Database>

const GUIDE       = 'fa150000-0000-4000-8000-00000000000a'
const GUIDE_LOGIN = { email: 'fa15-guide@seed.test', password: 'fa15-test-password-2026' }
const ADMIN_LOGIN = { email: 'admin@seed.test', password: 'seed-admin-password-2026' }
const PERMISSION_DENIED = '42501'

const client = (key: string | undefined): Db => createSupabaseClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!, key!, { auth: { autoRefreshToken: false, persistSession: false } },
)
const svc = client(process.env.SUPABASE_SERVICE_ROLE_KEY)
const anon = () => client(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
async function signedIn(login: { email: string; password: string }): Promise<Db> {
  const c = anon()
  const { error } = await c.auth.signInWithPassword(login)
  if (error != null) throw new Error(`sign-in failed for test account: ${error.message}`)
  return c
}
async function sweep(): Promise<void> {
  await svc.from('guides').delete().eq('id', GUIDE)
  const { data } = await svc.auth.admin.listUsers({ perPage: 1000 })
  for (const u of data?.users ?? []) if (u.email === GUIDE_LOGIN.email) await svc.auth.admin.deleteUser(u.id)
}
const must = ({ error }: { error: { message: string } | null }) => { if (error != null) throw new Error(error.message) }

let runId = ''

beforeAll(async () => {
  await sweep()
  const { data, error } = await svc.auth.admin.createUser({ ...GUIDE_LOGIN, email_confirm: true, app_metadata: { role: 'guide' } })
  if (error != null) throw new Error(error.message)
  must(await svc.from('guides').insert({ id: GUIDE, user_id: data.user.id, full_name: 'FA-A.15 Guide', country: 'Iceland', slug: 'fa15-guide' }))
  const started = await svc.rpc('guide_fact_run_start', { p_guide_id: GUIDE, p_actor: data.user.id })
  must(started)
  runId = started.data!
})
afterAll(sweep)

describe('guide_fact_runs', () => {
  it('the service key starts and finishes a run, with an audit_log row for each', async () => {
    must(await svc.rpc('guide_fact_run_finish', {
      p_id: runId, p_status: 'done', p_model: 'claude-sonnet-5-5', p_proposals_written: 2, p_quotes_rejected: 1,
      p_input_tokens: 1200, p_output_tokens: 300, p_cost_micros: 5400,
    }))
    const { data } = await svc.from('guide_fact_runs').select('status, finished_at, cost_micros, cost_currency').eq('id', runId).single()
    expect(data).toMatchObject({ status: 'done', cost_micros: 5400, cost_currency: 'USD' })
    expect(data?.finished_at).not.toBeNull()
    const { data: audit } = await svc.from('audit_log').select('operation').eq('record_id', runId).order('changed_at')
    expect(audit?.map(a => a.operation)).toEqual(['INSERT', 'UPDATE'])
  })

  it('a run ends once: a second finish is refused (55000) and changes nothing', async () => {
    const again = await svc.rpc('guide_fact_run_finish', {
      p_id: runId, p_status: 'failed', p_model: 'x', p_proposals_written: 0, p_quotes_rejected: 0,
      p_input_tokens: 0, p_output_tokens: 0, p_cost_micros: 0, p_failure: 'late',
    })
    expect(again.error?.code).toBe('55000')
    const { data } = await svc.from('guide_fact_runs').select('status').eq('id', runId).single()
    expect(data?.status).toBe('done')
  })

  it('the table refuses a cost below zero and a failed run without a reason', async () => {
    const started = await svc.rpc('guide_fact_run_start', { p_guide_id: GUIDE, p_actor: null as unknown as string })
    must(started)
    const tries = await Promise.all([
      svc.rpc('guide_fact_run_finish', {
        p_id: started.data!, p_status: 'done', p_model: 'm', p_proposals_written: 0, p_quotes_rejected: 0,
        p_input_tokens: 0, p_output_tokens: 0, p_cost_micros: -1,
      }),
      svc.rpc('guide_fact_run_finish', {
        p_id: started.data!, p_status: 'failed', p_model: 'm', p_proposals_written: 0, p_quotes_rejected: 0,
        p_input_tokens: 0, p_output_tokens: 0, p_cost_micros: 0,
      }),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(['23514', '23514'])
  })

  it.each([
    ['an anonymous visitor', null],
    ['a guide', GUIDE_LOGIN],
    ['an admin session', ADMIN_LOGIN],
  ])('%s is refused: read, write and both functions', async (_who, login) => {
    const c = login == null ? anon() : await signedIn(login)
    const tries = await Promise.all([
      c.from('guide_fact_runs').select('id').eq('id', runId),
      c.from('guide_fact_runs').update({ status: 'failed' }).eq('id', runId),
      c.from('guide_fact_runs').insert({ guide_id: GUIDE }),
      c.rpc('guide_fact_run_start', { p_guide_id: GUIDE, p_actor: GUIDE }),
      c.rpc('guide_fact_run_finish', {
        p_id: runId, p_status: 'failed', p_model: 'x', p_proposals_written: 0, p_quotes_rejected: 0,
        p_input_tokens: 0, p_output_tokens: 0, p_cost_micros: 0, p_failure: 'x',
      }),
    ])
    expect(tries.map(t => t.error?.code)).toEqual(Array(5).fill(PERMISSION_DENIED))
  })
})
