'use server'

/**
 * Auth Server Actions — sign in, sign up, sign out, reset password.
 *
 * All mutations go through the Supabase server client so session cookies
 * are written correctly. Redirects are intentionally NOT called in signIn /
 * signUp — the client components handle navigation after receiving { success: true }.
 * signOut is the exception: it uses redirect() so the session is cleared before
 * the page renders.
 */

import { redirect } from 'next/navigation'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { sendPasswordResetEmail } from '@/lib/email'
import { getAppUrl } from '@/lib/app-url'
import { isInviteCode } from '@/lib/auth/invite-link'

// ─── Return type ──────────────────────────────────────────────────────────────

export type AuthResult = { error: string } | { success: true }

// ─── Sign in ──────────────────────────────────────────────────────────────────

export async function signIn(email: string, password: string): Promise<AuthResult> {
  try {
    const supabase = await createClient()

    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      // Map common Supabase error codes to user-friendly messages
      if (error.message.toLowerCase().includes('invalid login credentials')) {
        return { error: 'Incorrect email or password. Please try again.' }
      }
      if (error.message.toLowerCase().includes('email not confirmed')) {
        return { error: 'Please confirm your email address before signing in.' }
      }
      return { error: error.message }
    }

    return { success: true }
  } catch (err) {
    console.error('[auth/signIn] Unexpected error:', err)
    return { error: 'An unexpected error occurred. Please try again.' }
  }
}

// ─── Sign up ──────────────────────────────────────────────────────────────────

/**
 * Self sign-up. Always creates an angler: the role is not a parameter, and nothing the caller
 * sends can change it. Guides get their account only through an invite link from FA
 * (FA-M.08, `src/actions/guide-invites.ts`); the `on_auth_user_created` trigger creates the
 * profile row as 'angler' and ignores account metadata (FA-1.93).
 */
export async function signUp(
  fullName: string,
  email: string,
  password: string,
): Promise<AuthResult> {
  try {
    const service = createServiceClient()

    // Create user directly — email_confirm: true skips the verification email
    // since mailer_autoconfirm is enabled on the Supabase project.
    const { data: created, error: createError } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    })

    if (createError != null) {
      if (
        createError.message.toLowerCase().includes('user already registered') ||
        createError.message.toLowerCase().includes('already been registered')
      ) {
        return { error: 'An account with this email already exists.' }
      }
      return { error: createError.message }
    }

    // The trigger normally creates the profile row; this only covers an account that has
    // none. ignoreDuplicates means it can never change an existing row's role.
    if (created.user != null) {
      await service
        .from('profiles')
        .upsert({ id: created.user.id, role: 'angler' }, { onConflict: 'id', ignoreDuplicates: true })
    }

    // Sign in immediately so the user lands signed in.
    const supabase = await createClient()
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })

    if (signInError != null) {
      console.error('[auth/signUp] Auto sign-in failed:', signInError.message)
    }

    return { success: true }
  } catch (err) {
    console.error('[auth/signUp] Unexpected error:', err)
    return { error: 'An unexpected error occurred. Please try again.' }
  }
}

// ─── Sign out ─────────────────────────────────────────────────────────────────

/**
 * Signs the current user out and redirects to /login.
 * Uses redirect() — call this via <form action={signOut}> in Server or Client Components.
 * The session cookie is cleared before the redirect resolves.
 *
 * FA-M.14: an optional `next` form field, used only by the invite page after an email_mismatch
 * refusal — `/invite/<code>` sends the user to /login?next=/invite/<same code>, so they can sign in
 * with the invite's address. Any other value is ignored (plain /login): no open redirect, and the code
 * only ever appears on /invite/ and /login (THIRD_PARTY_FREE_ROUTES).
 */
export async function signOut(formData?: FormData): Promise<never> {
  const supabase = await createClient()
  await supabase.auth.signOut()
  const next = formData?.get('next')
  const invitePath = typeof next === 'string' && next.startsWith('/invite/') && isInviteCode(next.slice('/invite/'.length))
  redirect(invitePath ? `/login?next=${encodeURIComponent(next)}` : '/login')
}

// ─── Update password ──────────────────────────────────────────────────────────

export async function updatePassword(newPassword: string): Promise<{ error?: string }> {
  try {
    const supabase = await createClient()
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) return { error: error.message }
    return {}
  } catch (err) {
    console.error('[auth/updatePassword] Unexpected error:', err)
    return { error: 'An unexpected error occurred. Please try again.' }
  }
}

// ─── Confirm password reset (the landing page's button) ──────────────────────

/**
 * POST from /auth/reset/confirm — the only place a recovery token is verified (FA-M.15).
 *
 * The email link only opens a landing page; nothing is verified on GET, so a refresh, a
 * double request or a link scanner can no longer burn the one-time token (prod 2026-11-27:
 * `/verify` 200 then 403 `otp_expired` for the same link 14 s later).
 *
 * If verification fails but this browser already holds a session from a verified recovery
 * token — the button pressed twice, or the first POST succeeded and the user came back —
 * the user goes on to /reset-password instead of seeing the error.
 */
export async function confirmPasswordReset(formData: FormData): Promise<never> {
  const tokenHash = formData.get('token_hash')
  const supabase = await createClient()

  if (typeof tokenHash === 'string' && tokenHash !== '') {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })
    if (error == null) redirect('/reset-password')
    console.error('[auth/confirmPasswordReset] verifyOtp error:', error.message)
  }

  if (await hasRecoverySession(supabase)) redirect('/reset-password')

  redirect('/forgot-password?error=invalid_link')
}

/**
 * A verified session that was signed in by a one-time token (AMR `otp` — what Supabase Auth
 * records for `verifyOtp({ type: 'recovery' })`; a password sign-in records `password`).
 * getClaims() verifies the JWT, it does not just decode the cookie.
 */
async function hasRecoverySession(supabase: Awaited<ReturnType<typeof createClient>>): Promise<boolean> {
  const { data, error } = await supabase.auth.getClaims()
  if (error != null || data == null) return false
  const amr = data.claims.amr ?? []
  return amr.some(entry => (typeof entry === 'string' ? entry : entry.method) === 'otp')
}

// ─── Reset password ───────────────────────────────────────────────────────────

const RESET_EMAIL_SEND_FAILED = "We couldn't send the email right now. Please try again in a minute."

export async function resetPassword(email: string): Promise<AuthResult> {
  try {
    // Use admin.generateLink() so we can send a custom branded email via Resend
    // instead of Supabase's default template.
    const supabase = createServiceClient()

    const { data, error } = await supabase.auth.admin.generateLink({
      type: 'recovery',
      email,
      options: {
        // /auth/reset is a dedicated no-query-param callback for password recovery.
        // It exchanges the code and redirects straight to /reset-password.
        // (Simpler to whitelist in Supabase than /auth/callback?next=...)
        redirectTo: `${await getAppUrl()}/auth/reset`,
      },
    })

    // Always return success to prevent email enumeration (don't reveal whether
    // an account exists for the given address).
    if (error != null || data == null) {
      if (error != null && !error.message.toLowerCase().includes('not found')) {
        console.error('[auth/resetPassword] generateLink error:', error.message)
      }
      return { success: true }
    }

    // Build a custom URL using the hashed_token instead of the Supabase-hosted
    // action_link. This lets /auth/reset verify with verifyOtp({ token_hash })
    // which works without a PKCE code_verifier — fixing the incompatibility
    // between admin.generateLink() and @supabase/ssr's exchangeCodeForSession().
    const resetUrl = `${await getAppUrl()}/auth/reset?token_hash=${data.properties.hashed_token}&type=recovery`

    // Awaited (FA-M.15): an un-awaited send is killed on Vercel when the function freezes
    // after the response (prod 2026-11-27 — `fetch failed` / ECONNRESET, email never sent).
    // sendEmail already retries transient failures; reaching the catch means it gave up.
    // The message is neutral: this branch is reached only for an existing account, so it
    // must not say anything about the account itself.
    try {
      await sendPasswordResetEmail({ to: email, resetUrl })
    } catch (err) {
      console.error('[auth/resetPassword] Email send error:', err)
      return { error: RESET_EMAIL_SEND_FAILED }
    }

    return { success: true }
  } catch (err) {
    console.error('[auth/resetPassword] Unexpected error:', err)
    return { error: 'An unexpected error occurred. Please try again.' }
  }
}
