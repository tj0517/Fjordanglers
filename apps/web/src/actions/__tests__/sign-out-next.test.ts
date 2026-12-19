/**
 * FA-M.14 — signOut takes an optional `next` form field, used only by the invite page's "Log out"
 * after an email_mismatch refusal: back to /login?next=/invite/<same code>. Anything other than an
 * invite path is ignored (plain /login, as before), so the action is no open redirect.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ signedOut: 0 }))

vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`) },
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { signOut: async () => { h.signedOut++; return { error: null } } } }),
  createServiceClient: () => ({}),
}))

import { signOut } from '@/actions/auth'

const CODE = 'Ab3_-x'.padEnd(43, 'Z')

function form(next?: string): FormData {
  const fd = new FormData()
  if (next != null) fd.set('next', next)
  return fd
}

beforeEach(() => { h.signedOut = 0 })

describe('signOut', () => {
  it('no next (every existing Log out) → /login', async () => {
    await expect(signOut()).rejects.toThrow('REDIRECT /login')
    await expect(signOut(form())).rejects.toThrow(/^REDIRECT \/login$/)
    expect(h.signedOut).toBe(2)
  })

  it('next=/invite/<code> → /login?next=/invite/<code> (same code), after signing out', async () => {
    await expect(signOut(form(`/invite/${CODE}`))).rejects.toThrow(
      `REDIRECT /login?next=${encodeURIComponent(`/invite/${CODE}`)}`,
    )
    expect(h.signedOut).toBe(1)
  })

  it.each([
    'https://evil.example/invite/' + CODE,
    '//evil.example',
    '/dashboard',
    `/invite/${CODE}?x=1`,
    `/invite/${CODE.slice(1)}`,
  ])('anything else (%j) → plain /login', async next => {
    await expect(signOut(form(next))).rejects.toThrow(/^REDIRECT \/login$/)
  })
})
