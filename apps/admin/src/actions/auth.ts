'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@fa/db/server'
import { forgetKeptScreens } from '@/lib/data-changed'
import { safeNextPath } from '@/lib/safe-next'

export interface SignInState {
  /** Given back so the form keeps the address after a refused attempt. */
  email: string
  errors: { email?: string; password?: string; form?: string }
}

const WRONG_CREDENTIALS = 'Incorrect email or password. Please try again.'
const UNAVAILABLE = 'An unexpected error occurred. Please try again.'

/** Same accounts as the website, its own session: the cookie belongs to this host only. */
export async function signIn(_previous: SignInState, form: FormData): Promise<SignInState> {
  const email = text(form, 'email').trim()
  const password = text(form, 'password')

  const errors: SignInState['errors'] = {}
  if (email === '') errors.email = 'Email is required.'
  if (password === '') errors.password = 'Password is required.'
  if (Object.keys(errors).length > 0) return { email, errors }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error != null) {
    // One message for every refusal (unknown address, wrong password, unconfirmed or blocked
    // account): a specific one would tell a stranger that the account exists.
    const status = error.status ?? 0
    const unavailable = status === 0 || status === 429 || status >= 500
    if (unavailable) console.error('[admin/signIn] Supabase Auth did not answer:', error.message)
    return { email, errors: { form: unavailable ? UNAVAILABLE : WRONG_CREDENTIALS } }
  }

  await forgetKeptScreens()
  redirect(safeNextPath(form.get('next')))
}

/** Ends the panel's session only (`local`): the website and other devices stay signed in. */
export async function signOut(): Promise<never> {
  const supabase = await createClient()
  await supabase.auth.signOut({ scope: 'local' })
  // Another tab of this browser may still hold screens of this person (FA-A.43).
  await forgetKeptScreens()
  redirect('/login')
}

function text(form: FormData, name: string): string {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}
