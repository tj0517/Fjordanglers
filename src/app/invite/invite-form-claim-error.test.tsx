// @vitest-environment jsdom
/**
 * FA-M.14 §4 — on the invite page a signed-in user who is refused sees the reason's message
 * (from claimGuideInvite) under the heading; a signed-out visitor still gets the password form.
 * Only `email_mismatch` (claim result `wrongAccount: true`) adds "Log out", which signs out back to
 * /login?next=/invite/<same code> (tj 2026-11-28).
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup, fireEvent } from '@testing-library/react'

const claim = vi.fn()
vi.mock('@/actions/auth', () => ({ signOut: vi.fn() }))
vi.mock('@/actions/guide-invites', () => ({
  claimGuideInvite: (...a: unknown[]) => claim(...a),
  acceptGuideInvite: vi.fn(),
}))

import { InviteForm } from './[token]/InviteForm'

afterEach(() => { cleanup(); claim.mockReset() })

const PROPS = { token: 'A'.repeat(43), guideName: 'Anna Berg', email: 'anna@seed.test' }

describe('InviteForm — signed in', () => {
  it.each([
    'This invite was sent to a different email address. Log out and sign in with that address, or ask us for a new link.',
    'This account is already linked to a guide profile.',
  ])('shows %j after a refused link', async message => {
    claim.mockResolvedValue({ error: message })
    const { getByRole, findByRole } = render(<InviteForm {...PROPS} signedIn />)
    fireEvent.click(getByRole('button', { name: 'Link this account to my listing' }))
    expect((await findByRole('alert')).textContent).toBe(message)
    expect(claim).toHaveBeenCalledWith(PROPS.token)
  })

  it('signed out: the password form, no Link button (unchanged)', () => {
    const { getByRole, queryByRole } = render(<InviteForm {...PROPS} signedIn={false} />)
    expect(getByRole('button', { name: 'Create my account' })).toBeTruthy()
    expect(queryByRole('button', { name: 'Link this account to my listing' })).toBeNull()
  })
})

const MISMATCH = 'This invite was sent to a different email address. Log out and sign in with that address, or ask us for a new link.'

describe('InviteForm — Log out after a wrong-account refusal', () => {
  it('email_mismatch → "Log out" under the message, posting next=/invite/<same code>', async () => {
    claim.mockResolvedValue({ error: MISMATCH, wrongAccount: true })
    const { getByRole, findByRole } = render(<InviteForm {...PROPS} signedIn />)
    fireEvent.click(getByRole('button', { name: 'Link this account to my listing' }))
    expect((await findByRole('alert')).textContent).toBe(MISMATCH)
    const logOut = getByRole('button', { name: 'Log out' })
    const form = logOut.closest('form')!
    expect(new FormData(form).get('next')).toBe(`/invite/${PROPS.token}`)
  })

  it.each([
    'This account is already linked to a guide profile.',
    "Admin accounts can't be linked to a guide profile.",
    'This guide profile is already linked to another account — get in touch with us.',
    'This invite link is no longer valid — ask FjordAnglers for a new one.',
  ])('other refusal (%j) → no Log out', async message => {
    claim.mockResolvedValue({ error: message })
    const { getByRole, findByRole, queryByRole } = render(<InviteForm {...PROPS} signedIn />)
    fireEvent.click(getByRole('button', { name: 'Link this account to my listing' }))
    expect((await findByRole('alert')).textContent).toBe(message)
    expect(queryByRole('button', { name: 'Log out' })).toBeNull()
  })
})
