/**
 * The /<hub>/<page> route and its admin preview (FA-7.01), against the local Supabase stack and the
 * seed rows (supabase/seed.sql, FA-7.01 block). Env is loaded by src/tests/setup.ts (local-only fuse).
 *
 * The preview's guard is the real isAdminRequest() → requireAdmin(): `createClient` (the cookie
 * session) is replaced by a client signed in as a seed user, so "an angler gets 404" is the real
 * role check against the real `profiles` row.
 *
 * Red proofs: the public route 404s a hidden page, an unknown page and an unknown hub; the preview
 * 404s an angler and an anonymous caller on a page that exists.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { ReactElement } from 'react'
import type { Database } from '@/lib/supabase/database.types'

const h = vi.hoisted(() => {
  class NotFoundError extends Error {}
  return { as: 'admin' as 'admin' | 'angler' | 'anon', NotFoundError }
})

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: <T,>(fn: T) => fn,
}))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new h.NotFoundError('NEXT_NOT_FOUND') },
}))
vi.mock('@/lib/env', () => ({
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  },
}))
vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))

const ACCOUNTS = {
  admin:  { email: 'admin@seed.test',  password: 'seed-admin-password-2026' },
  angler: { email: 'angler@seed.test', password: 'seed-angler-password-2026' },
} as const
const signedIn: Partial<Record<'admin' | 'angler', SupabaseClient<Database>>> = {}

async function sessionClient(who: 'admin' | 'angler' | 'anon'): Promise<SupabaseClient<Database>> {
  const client = createSupabase<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
  if (who === 'anon') return client
  const cached = signedIn[who]
  if (cached != null) return cached
  const { error } = await client.auth.signInWithPassword(ACCOUNTS[who])
  if (error != null) throw new Error(`seed sign-in failed for ${who}: ${error.message}`)
  signedIn[who] = client
  return client
}

vi.mock('@/lib/supabase/server', async importOriginal => {
  const original = await importOriginal<typeof import('@/lib/supabase/server')>()
  return { ...original, createClient: () => sessionClient(h.as) }
})

import LandingPageRoute, { generateMetadata, generateStaticParams, revalidate } from '../page'
import LandingPagePreviewRoute, { dynamic, metadata as previewMetadata } from '../preview/page'

const params = (destination: string, page: string) => ({ params: Promise.resolve({ destination, page }) })

/** The route's answer as an HTTP-like status: 404 when it calls notFound(), else 200 + the HTML. */
async function respond(route: (p: ReturnType<typeof params>) => Promise<ReactElement>, destination: string, page: string) {
  try {
    const html = renderToStaticMarkup(await route(params(destination, page)))
    return { status: 200, html }
  } catch (err) {
    if (err instanceof h.NotFoundError) return { status: 404, html: '' }
    throw err
  }
}

beforeEach(() => { h.as = 'anon' })

describe('public route /<hub>/<page>', () => {
  it('ISR like the hub', () => {
    expect(revalidate).toBe(60)
  })

  it('visible seed page → 200, visible section drawn, hidden section absent', async () => {
    const res = await respond(LandingPageRoute, 'iceland', 'example')
    expect(res.status).toBe(200)
    expect(res.html).toContain('<h1')
    expect(res.html).toContain('A visible section')
    expect(res.html).not.toContain('A hidden section')
    expect(res.html).not.toContain('Admin preview')
  })

  it.each([
    ['hidden page', 'iceland', 'example-hidden'],
    ['unknown page', 'iceland', 'no-such-page'],
    ['unknown hub', 'nowhere', 'example'],
  ])('red: %s → 404', async (_label, destination, page) => {
    expect((await respond(LandingPageRoute, destination, page)).status).toBe(404)
  })

  it('metadata: title, description, canonical and og:url', async () => {
    const meta = await generateMetadata(params('iceland', 'example'))
    expect(meta.title).toBe('Example page — Iceland')
    expect(meta.description).toMatch(/^SEED — a visible page/)
    expect(meta.alternates?.canonical).toBe('https://www.fjordanglers.com/iceland/example')
    expect(meta.openGraph?.url).toBe('https://www.fjordanglers.com/iceland/example')
  })

  it('metadata of a hidden page is empty — nothing leaks through <head>', async () => {
    expect(await generateMetadata(params('iceland', 'example-hidden'))).toEqual({})
  })

  it('static params: visible pages only', async () => {
    const all = await generateStaticParams()
    expect(all).toContainEqual({ destination: 'iceland', page: 'example' })
    expect(all).not.toContainEqual({ destination: 'iceland', page: 'example-hidden' })
  })
})

describe('preview route /<hub>/<page>/preview', () => {
  it('dynamic and noindex', () => {
    expect(dynamic).toBe('force-dynamic')
    expect(previewMetadata.robots).toEqual({ index: false, follow: false })
  })

  it('admin → 200 with the hidden page and its section', async () => {
    h.as = 'admin'
    const res = await respond(LandingPagePreviewRoute, 'iceland', 'example-hidden')
    expect(res.status).toBe(200)
    expect(res.html).toContain('Hidden example page')
    expect(res.html).toContain('Section of a hidden page')
    expect(res.html).toContain('this page is hidden')
  })

  it('admin → hidden section of a visible page shown and marked', async () => {
    h.as = 'admin'
    const res = await respond(LandingPagePreviewRoute, 'iceland', 'example')
    expect(res.html).toContain('A hidden section')
    expect(res.html).toContain('Hidden section')
  })

  it('admin + unknown page → 404, not a 500', async () => {
    h.as = 'admin'
    expect((await respond(LandingPagePreviewRoute, 'iceland', 'no-such-page')).status).toBe(404)
  })

  it.each(['angler', 'anon'] as const)('red: %s → 404 on a page that exists', async who => {
    h.as = who
    expect((await respond(LandingPagePreviewRoute, 'iceland', 'example-hidden')).status).toBe(404)
    expect((await respond(LandingPagePreviewRoute, 'iceland', 'example')).status).toBe(404)
  })
})
