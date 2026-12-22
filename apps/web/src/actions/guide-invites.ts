'use server'

/**
 * Guide invites (FA-M.08) — the only way an account gets bound to a `guides` row.
 *
 * Admin side (requireAdmin first):
 *   issueGuideInvite(guideId, email)   → a one-time link, shown once (only its sha256 is stored)
 *   (the work is in @fa/db/guides/app-access since FA-A.16, shared with the new panel)
 *   revokeGuideInvite(inviteId, guideId)
 *   getGuideAccountSummary(guideId)    → what the admin "Guide account" card shows
 *
 * Guide side (the code in the link is the credential):
 *   getGuideInviteByToken(code)        → listing name + e-mail for an open invite, else null
 *   acceptGuideInvite(code, password)  → creates the account for the invite e-mail, binds it
 *   claimGuideInvite(code)             → binds the signed-in account (its e-mail must match)
 *
 * The binding itself (invite used + guides.user_id + profiles.role='guide' + audit_log row)
 * happens in one transaction inside `redeem_guide_invite` — see
 * supabase/migrations/20261113000000_add_guide_invites.sql. Nothing here decides a role from
 * client input or account metadata (FA-1.93).
 */

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@fa/db/auth/guards'
import { createClient, createServiceClient } from '@fa/db/server'
import { getAppUrl } from '@/lib/app-url'
import {
  INVITE_REFUSAL_REASONS, issueGuideInvite as issueInvite, readGuideAccountSummary, revokeGuideInvite as revokeInvite,
  type GuideAccountSummary, type InviteRefusalReason,
} from '@fa/db/guides/app-access'
import { hashInviteCode } from '@fa/db/guides/app-tokens'
import { isInviteCode } from '@/lib/auth/invite-link'

/** The one message a visitor sees for any unusable link — the reason is only on the admin card. */
const INVITE_INVALID = 'This invite link is no longer valid — ask FjordAnglers for a new one.'

const MIN_PASSWORD = 8

/**
 * What a SIGNED-IN account presenting a code reads when redeem_guide_invite refuses it (FA-M.14, tj
 * 2026-11-27). A dead link (expired / used / revoked / not found) keeps the one generic line. Nothing new
 * leaks: the open invite's page already shows its e-mail to whoever holds the code.
 */
const CLAIM_REFUSAL: Record<InviteRefusalReason, string> = {
  not_found: INVITE_INVALID,
  revoked: INVITE_INVALID,
  used: INVITE_INVALID,
  expired: INVITE_INVALID,
  email_mismatch: 'This invite was sent to a different email address. Log out and sign in with that address, or ask us for a new link.',
  account_already_linked: 'This account is already linked to a guide profile.',
  account_is_admin: 'Admin accounts can\'t be linked to a guide profile.',
  guide_already_linked: 'This guide profile is already linked to another account — get in touch with us.',
}

function claimRefusalMessage(outcome: string): string {
  const reason = INVITE_REFUSAL_REASONS.find(r => r === outcome)
  return reason == null ? INVITE_INVALID : CLAIM_REFUSAL[reason]
}

// ─── Shared read ──────────────────────────────────────────────────────────────

type OpenInvite = { id: string; guideId: string; guideName: string; email: string; tokenHash: string }

/** The invite behind a code, only while it is open (not used, not revoked, not expired). */
async function findOpenInvite(code: string): Promise<OpenInvite | null> {
  if (!isInviteCode(code)) return null
  const tokenHash = hashInviteCode(code)

  const svc = createServiceClient()
  const { data } = await svc
    .from('guide_invites')
    .select('id, guide_id, email, expires_at, redeemed_at, revoked_at, guides(full_name)')
    .eq('token_hash', tokenHash)
    .maybeSingle()

  if (data == null || data.redeemed_at != null || data.revoked_at != null) return null
  if (new Date(data.expires_at) <= new Date()) return null

  return {
    id: data.id,
    guideId: data.guide_id,
    guideName: data.guides?.full_name ?? '',
    email: data.email,
    tokenHash,
  }
}

async function redeem(
  tokenHash: string,
  userId: string,
  userEmail: string | null,
): Promise<{ outcome: string; guideId: string | null }> {
  const svc = createServiceClient()
  const { data, error } = await svc.rpc('redeem_guide_invite', {
    p_token_hash: tokenHash,
    p_user_id: userId,
    p_user_email: userEmail ?? '',
  })
  if (error != null) {
    console.error('[guide-invites/redeem] rpc failed:', error.message)
    return { outcome: 'error', guideId: null }
  }
  const row = data?.[0]
  return { outcome: row?.outcome ?? 'error', guideId: row?.bound_guide_id ?? null }
}

// ─── Guide side ───────────────────────────────────────────────────────────────

export type InvitePreview = { guideName: string; email: string }

/** Public, code-gated: what the invite page shows. Null for any unusable code. */
export async function getGuideInviteByToken(code: string): Promise<InvitePreview | null> {
  const invite = await findOpenInvite(code)
  return invite == null ? null : { guideName: invite.guideName, email: invite.email }
}

export type AcceptInviteResult =
  | { success: true }
  | { existingAccount: true }
  | { error: string }

/**
 * Signed-out guide: create the account for the invite e-mail with this password, bind it to
 * the listing, sign in. If the e-mail already has an account, nothing is created and the page
 * asks the guide to sign in and claim the invite instead (tj decision D5).
 */
export async function acceptGuideInvite(code: string, password: string): Promise<AcceptInviteResult> {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    return { error: `Password must be at least ${MIN_PASSWORD} characters.` }
  }

  const invite = await findOpenInvite(code)
  if (invite == null) return { error: INVITE_INVALID }

  const svc = createServiceClient()
  const { data: created, error: createErr } = await svc.auth.admin.createUser({
    email: invite.email,
    password,
    // The e-mail was set by FA on the invite (D4) and the code proves the link reached its
    // holder; Supabase sends no confirmation mail on this path.
    email_confirm: true,
    user_metadata: { full_name: invite.guideName },
  })

  if (createErr != null || created.user == null) {
    const msg = createErr?.message.toLowerCase() ?? ''
    if (msg.includes('already been registered') || msg.includes('already registered') || msg.includes('already exists')) {
      return { existingAccount: true }
    }
    console.error('[guide-invites/accept] createUser failed:', createErr?.message)
    return { error: 'Could not create your account. Please try again.' }
  }

  const userId = created.user.id
  const { outcome } = await redeem(invite.tokenHash, userId, created.user.email ?? null)

  if (outcome !== 'redeemed') {
    // Lost a race (the same link used twice at once) or the listing changed under us: remove
    // the account this call just created so no orphan login is left behind.
    const { error: delErr } = await svc.auth.admin.deleteUser(userId)
    if (delErr != null) console.error('[guide-invites/accept] cleanup deleteUser failed:', delErr.message)
    return { error: INVITE_INVALID }
  }

  const supabase = await createClient()
  const { error: signInErr } = await supabase.auth.signInWithPassword({ email: invite.email, password })
  if (signInErr != null) {
    // The account is bound; the guide can still sign in from /login.
    console.error('[guide-invites/accept] sign-in after redeem failed:', signInErr.message)
  }

  return { success: true }
}

/**
 * Signed-in account: bind it to the invite's listing. Refused unless the account's e-mail — read by
 * the server from Supabase Auth — equals the invite e-mail (and the other checks in the function pass);
 * the reason is recorded for the admin card and, since FA-M.14, shown to the account (CLAIM_REFUSAL).
 */
/** `wrongAccount`: refused for email_mismatch — the page offers "Log out" to sign in with the invite's address. */
export type ClaimInviteResult = { success: true } | { error: string; wrongAccount?: true }

export async function claimGuideInvite(code: string): Promise<ClaimInviteResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (user == null) return { error: 'Please sign in first.' }

  if (!isInviteCode(code)) return { error: INVITE_INVALID }

  const { outcome } = await redeem(hashInviteCode(code), user.id, user.email ?? null)
  if (outcome === 'email_mismatch') return { error: claimRefusalMessage(outcome), wrongAccount: true }
  if (outcome !== 'redeemed') return { error: claimRefusalMessage(outcome) }

  return { success: true }
}

// ─── Admin side ───────────────────────────────────────────────────────────────
// The work is in @fa/db/guides/app-access (FA-A.16), shared with the new panel's guide card.

export type IssueInviteResult = { success: true; link: string; expiresAt: string } | { error: string }

const ISSUE_REFUSAL: Record<'bad_email' | 'guide_already_linked' | 'guide_not_found' | 'failed', string> = {
  bad_email: 'Enter a valid e-mail address.',
  guide_already_linked: 'This guide already has an account.',
  guide_not_found: 'Guide not found.',
  failed: 'Could not create the invite. Please try again.',
}

/** Issue a new invite for a listing (revokes its open one). The link is returned once. */
export async function issueGuideInvite(guideId: string, email: string): Promise<IssueInviteResult> {
  const { userId: adminId } = await requireAdmin()
  if (typeof guideId !== 'string' || typeof email !== 'string') return { error: ISSUE_REFUSAL.failed }

  const issued = await issueInvite({ guideId, email, actorId: adminId })
  if (!issued.ok) return { error: ISSUE_REFUSAL[issued.reason] }

  revalidatePath(`/admin/guides/${guideId}`)
  return { success: true, link: `${await getAppUrl()}/invite/${issued.code}`, expiresAt: issued.expiresAt }
}

export async function revokeGuideInvite(inviteId: string, guideId: string): Promise<{ success: true } | { error: string }> {
  const { userId: adminId } = await requireAdmin()
  if (typeof inviteId !== 'string') return { error: 'This invite is no longer open.' }

  const outcome = await revokeInvite({ inviteId, actorId: adminId })
  if (outcome === 'failed') return { error: 'Could not revoke the invite. Please try again.' }
  if (outcome === 'not_open') return { error: 'This invite is no longer open.' }

  revalidatePath(`/admin/guides/${guideId}`)
  return { success: true }
}

/** What the admin "Guide account" card shows for one listing. */
export async function getGuideAccountSummary(guideId: string): Promise<GuideAccountSummary | null> {
  await requireAdmin()
  return readGuideAccountSummary(guideId)
}
