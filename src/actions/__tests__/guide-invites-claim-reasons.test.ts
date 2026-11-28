/**
 * FA-M.14 §4 — a signed-in account that presents an open invite and is refused sees why, by the reason
 * redeem_guide_invite returns (not one generic line). The database function is replaced here by its
 * outcome; the real refusals against the local stack are in guide-accounts.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  user: { id: 'u-1', email: 'anna@seed.test' } as { id: string; email: string } | null,
  outcome: 'redeemed' as string,
  rpcError: null as { message: string } | null,
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth/guards', () => ({ requireAdmin: vi.fn() }))
vi.mock('@/lib/app-url', () => ({ getAppUrl: async () => 'http://localhost:3000' }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.user } }) } }),
  createServiceClient: () => ({
    rpc: async () => ({ data: h.rpcError == null ? [{ outcome: h.outcome, bound_guide_id: null }] : null, error: h.rpcError }),
  }),
}))

import { claimGuideInvite } from '@/actions/guide-invites'

const CODE = 'A'.repeat(43)
const INVALID = 'This invite link is no longer valid — ask FjordAnglers for a new one.'

beforeEach(() => { h.user = { id: 'u-1', email: 'anna@seed.test' }; h.rpcError = null })

describe('claimGuideInvite — message per refusal reason (signed in)', () => {
  it('email_mismatch → its message, flagged so the page offers "Log out"', async () => {
    h.outcome = 'email_mismatch'
    expect(await claimGuideInvite(CODE)).toEqual({
      error: 'This invite was sent to a different email address. Log out and sign in with that address, or ask us for a new link.',
      wrongAccount: true,
    })
  })

  it.each([
    ['account_already_linked', 'This account is already linked to a guide profile.'],
    ['account_is_admin', 'Admin accounts can\'t be linked to a guide profile.'],
    ['guide_already_linked', 'This guide profile is already linked to another account — get in touch with us.'],
    ['expired', INVALID],
    ['used', INVALID],
    ['revoked', INVALID],
    ['not_found', INVALID],
  ])('%s → %s', async (outcome, message) => {
    h.outcome = outcome
    expect(await claimGuideInvite(CODE)).toEqual({ error: message })
  })

  it('redeemed → success', async () => {
    h.outcome = 'redeemed'
    expect(await claimGuideInvite(CODE)).toEqual({ success: true })
  })

  it('a failing RPC or an unknown outcome → the generic line', async () => {
    h.rpcError = { message: 'boom' }
    expect(await claimGuideInvite(CODE)).toEqual({ error: INVALID })
    h.rpcError = null; h.outcome = 'something_new'
    expect(await claimGuideInvite(CODE)).toEqual({ error: INVALID })
  })

  it('signed out / malformed code: unchanged', async () => {
    expect(await claimGuideInvite('short')).toEqual({ error: INVALID })
    h.user = null
    expect(await claimGuideInvite(CODE)).toEqual({ error: 'Please sign in first.' })
  })
})
