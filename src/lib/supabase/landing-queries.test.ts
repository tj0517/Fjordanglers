/**
 * Integration test for pages built from sections (FA-7.01) against the local Supabase stack.
 * Env is loaded by vitest setupFiles (src/tests/setup.ts), whose fuse aborts on a non-local URL.
 *
 * Reads the seed rows (supabase/seed.sql, FA-7.01 block):
 *   /iceland/example         visible — one visible section, one hidden section
 *   /iceland/example-hidden  hidden  — one (visible) section
 * Writes nothing that survives: every write attempted here is one that must be refused.
 *
 * The admin guard is the real requireAdmin(): `createClient` (the cookie session) is replaced by a
 * client signed in as a seed user, so "an angler is refused" is the real role check.
 *
 * Red proofs: the hidden page, the hidden section and the section of the hidden page exist (read
 * with the service role) but return 0 rows to anon; INSERT / UPDATE / DELETE as `authenticated`
 * are refused; the preview read throws for an angler and for anonymous.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'

const h = vi.hoisted(() => ({ as: 'admin' as 'admin' | 'angler' | 'anon' }))

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: <T,>(fn: T) => fn,
}))

vi.mock('@/lib/env', () => ({
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  },
}))

const ACCOUNTS = {
  admin:  { email: 'admin@seed.test',  password: 'seed-admin-password-2026' },
  angler: { email: 'angler@seed.test', password: 'seed-angler-password-2026' },
} as const

const signedIn: Partial<Record<'admin' | 'angler', SupabaseClient<Database>>> = {}

function browserClient(): SupabaseClient<Database> {
  return createSupabase<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}

async function sessionClient(who: 'admin' | 'angler' | 'anon'): Promise<SupabaseClient<Database>> {
  if (who === 'anon') return browserClient()
  const cached = signedIn[who]
  if (cached != null) return cached
  const client = browserClient()
  const { error } = await client.auth.signInWithPassword(ACCOUNTS[who])
  if (error != null) throw new Error(`seed sign-in failed for ${who}: ${error.message}`)
  signedIn[who] = client
  return client
}

vi.mock('@/lib/supabase/server', async importOriginal => {
  const original = await importOriginal<typeof import('@/lib/supabase/server')>()
  return { ...original, createClient: () => sessionClient(h.as) }
})

import { createServiceClient } from '@/lib/supabase/server'
import {
  getLandingPage, getLandingPagePreview, getPrerenderableLandingParams, getVisibleLandingPages,
} from './landing-queries'

const VISIBLE_PAGE   = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a17010'
const VISIBLE_SECT   = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a17011'
const HIDDEN_SECT    = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a17012'
const HIDDEN_PAGE    = 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a27010'
const HIDDEN_PAGE_SECT = 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a27011'

const svc = createServiceClient()

beforeEach(() => { h.as = 'admin' })

describe('RLS as anon — only visible sections of visible pages', () => {
  it('the visible page and its visible section are readable', async () => {
    const anon = browserClient()
    const { data: pages, error } = await anon.from('landing_pages').select('id').eq('id', VISIBLE_PAGE)
    expect(error).toBeNull()
    expect(pages).toHaveLength(1)
    const { data: sections } = await anon.from('landing_sections').select('id').eq('id', VISIBLE_SECT)
    expect(sections).toHaveLength(1)
  })

  it.each([
    ['hidden page',                        'landing_pages',    HIDDEN_PAGE],
    ['hidden section on a visible page',   'landing_sections', HIDDEN_SECT],
    ['visible section on a hidden page',   'landing_sections', HIDDEN_PAGE_SECT],
  ] as const)('red: %s — the row exists, anon gets 0 rows', async (_label, table, id) => {
    const { data: asService } = await svc.from(table).select('id').eq('id', id)
    expect(asService).toHaveLength(1)
    const { data: asAnon, error } = await browserClient().from(table).select('id').eq('id', id)
    expect(error).toBeNull()
    expect(asAnon).toHaveLength(0)
  })
})

describe('RLS as authenticated — no browser writes', () => {
  beforeEach(() => { h.as = 'angler' })

  it('red: INSERT a page is refused', async () => {
    const client = await sessionClient('angler')
    const { error } = await client.from('landing_pages').insert({
      hub_slug: 'iceland', slug: 'fa701-rogue', meta_title: 't', meta_description: 'd', h1: 'h', visible: true,
    })
    expect(error?.code).toBe('42501')
    const { data } = await svc.from('landing_pages').select('id').eq('slug', 'fa701-rogue')
    expect(data).toHaveLength(0)
  })

  it('red: INSERT a section is refused', async () => {
    const client = await sessionClient('angler')
    const { error } = await client.from('landing_sections').insert({ page_id: VISIBLE_PAGE, type: 'rich_text', position: 900 })
    expect(error?.code).toBe('42501')
  })

  it('red: UPDATE visible on the hidden page is refused and the page stays hidden', async () => {
    const client = await sessionClient('angler')
    const { error } = await client.from('landing_pages').update({ visible: true }).eq('id', HIDDEN_PAGE)
    expect(error?.code).toBe('42501')
    const { data } = await svc.from('landing_pages').select('visible').eq('id', HIDDEN_PAGE).single()
    expect(data?.visible).toBe(false)
  })

  it('red: DELETE a section is refused', async () => {
    const client = await sessionClient('angler')
    const { error } = await client.from('landing_sections').delete().eq('id', VISIBLE_SECT)
    expect(error?.code).toBe('42501')
    const { data } = await svc.from('landing_sections').select('id').eq('id', VISIBLE_SECT)
    expect(data).toHaveLength(1)
  })
})

describe('getLandingPage — the public read', () => {
  it('visible page → page with its visible sections only, in order', async () => {
    const page = await getLandingPage('iceland', 'example')
    expect(page).not.toBeNull()
    expect(page?.h1).toBe('Example page')
    expect(page?.cta).toEqual({ label: 'Send an inquiry', href: '#inquiry' })
    expect(page?.sections.map(s => s.id)).toEqual([VISIBLE_SECT])
  })

  it.each([
    ['hidden page',  'iceland', 'example-hidden'],
    ['unknown page', 'iceland', 'no-such-page'],
    ['unknown hub',  'nowhere', 'example'],
    ['malformed slug', 'iceland', 'Example'],
  ])('%s → null', async (_label, hub, slug) => {
    expect(await getLandingPage(hub, slug)).toBeNull()
  })

  it('visible pages / prerender params: example in, example-hidden out', async () => {
    const pages = await getVisibleLandingPages()
    expect(pages.map(p => `${p.hubSlug}/${p.slug}`)).toContain('iceland/example')
    expect(pages.map(p => `${p.hubSlug}/${p.slug}`)).not.toContain('iceland/example-hidden')
    expect(await getPrerenderableLandingParams()).toContainEqual({ destination: 'iceland', page: 'example' })
  })
})

describe('getLandingPagePreview — admin only, hidden included', () => {
  it('admin → the hidden page with its section', async () => {
    h.as = 'admin'
    const page = await getLandingPagePreview('iceland', 'example-hidden')
    expect(page?.visible).toBe(false)
    expect(page?.sections.map(s => s.id)).toEqual([HIDDEN_PAGE_SECT])
  })

  it('admin → the visible page with its hidden section, flagged', async () => {
    h.as = 'admin'
    const page = await getLandingPagePreview('iceland', 'example')
    expect(page?.sections.map(s => [s.id, s.visible])).toEqual([[VISIBLE_SECT, true], [HIDDEN_SECT, false]])
  })

  it.each(['angler', 'anon'] as const)('red: %s → throws, nothing read', async who => {
    h.as = who
    await expect(getLandingPagePreview('iceland', 'example-hidden')).rejects.toThrow()
  })
})
