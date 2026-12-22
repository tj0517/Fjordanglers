/**
 * What FA manages of the guide app (moved from apps/web in FA-A.16, so the old panel and the new guide
 * card run the same code): the account invite, the calendar link, and the reads behind "Account",
 * "Push" and "Calendar" on the card.
 *
 * SERVER-ONLY (the service client), and nothing here checks who is calling: every caller runs its
 * guard first — requireAdmin() in the old panel, requireStaff() in the new one — and passes the id it
 * returns as `actorId`. Each write is one database function that writes its audit_log row in the same
 * transaction (FA-M.08, FA-M.09). The plain codes are returned once, to be shown once; they are never
 * stored, logged or put into an error.
 */
import { createServiceClient } from '../server'
import { generateCalendarConnectToken, generateInviteCode, hashInviteCode } from './app-tokens'

// ─── Invite ──────────────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type IssueInviteOutcome =
  | { ok: true; code: string; expiresAt: string }
  | { ok: false; reason: 'bad_email' | 'guide_already_linked' | 'guide_not_found' | 'failed' }

/** A new one-time invite for the guide's listing; the database revokes the listing's open one. */
export async function issueGuideInvite(input: { guideId: string; email: string; actorId: string }): Promise<IssueInviteOutcome> {
  const email = input.email.trim().toLowerCase()
  if (!EMAIL_RE.test(email)) return { ok: false, reason: 'bad_email' }

  const code = generateInviteCode()
  const svc = createServiceClient()
  const { data: inviteId, error } = await svc.rpc('issue_guide_invite', {
    p_guide_id: input.guideId, p_email: email, p_token_hash: hashInviteCode(code), p_admin_id: input.actorId,
  })
  if (error != null || inviteId == null) {
    if (error?.message.includes('guide_already_linked')) return { ok: false, reason: 'guide_already_linked' }
    if (error?.message.includes('guide_not_found')) return { ok: false, reason: 'guide_not_found' }
    console.error('[guide-app/invite] issue failed:', error?.message ?? 'no id')
    return { ok: false, reason: 'failed' }
  }
  const { data: row } = await svc.from('guide_invites').select('expires_at').eq('id', inviteId).single()
  return { ok: true, code, expiresAt: row?.expires_at ?? '' }
}

/** Revokes an open invite. `not_open`: it was used, revoked or expired before. */
export async function revokeGuideInvite(input: { inviteId: string; actorId: string }): Promise<'revoked' | 'not_open' | 'failed'> {
  const { data, error } = await createServiceClient().rpc('revoke_guide_invite', {
    p_invite_id: input.inviteId, p_admin_id: input.actorId,
  })
  if (error != null) {
    console.error('[guide-app/invite] revoke failed:', error.message)
    return 'failed'
  }
  return data === true ? 'revoked' : 'not_open'
}

export type InviteRefusalReason =
  | 'not_found' | 'revoked' | 'used' | 'expired' | 'email_mismatch'
  | 'account_is_admin' | 'account_already_linked' | 'guide_already_linked'

export const INVITE_REFUSAL_REASONS: readonly InviteRefusalReason[] = [
  'not_found', 'revoked', 'used', 'expired', 'email_mismatch',
  'account_is_admin', 'account_already_linked', 'guide_already_linked',
]

type GuideInviteState = 'open' | 'expired' | 'used' | 'revoked'

export interface GuideAccountSummary {
  /** The bound account, when guides.user_id is set. */
  account: { email: string | null; linkedAt: string | null } | null
  /** The latest invite of the listing, if any. */
  invite: {
    id: string
    email: string
    state: GuideInviteState
    createdAt: string
    expiresAt: string
    redeemedAt: string | null
    revokedAt: string | null
    /** The last refused redemption of this invite (e.g. a different signed-in account). */
    lastRefusal: { reason: InviteRefusalReason; at: string } | null
  } | null
  /** Legacy guides.invite_email — only a prefill for a new invite; it binds nothing. */
  legacyInviteEmail: string | null
  /** The guide's login has at least one browser subscribed to push notifications (FA-M.12). */
  pushOn: boolean
}

/** What the "Guide account" card (old panel) and the APP section (new card) show. Null: no such guide. */
export async function readGuideAccountSummary(guideId: string): Promise<GuideAccountSummary | null> {
  const svc = createServiceClient()
  const { data: guide } = await svc.from('guides').select('id, user_id, invite_email').eq('id', guideId).maybeSingle()
  if (guide == null) return null

  const { data: inv } = await svc
    .from('guide_invites')
    .select('id, email, created_at, expires_at, redeemed_at, revoked_at')
    .eq('guide_id', guideId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  let invite: GuideAccountSummary['invite'] = null
  if (inv != null) {
    const state: GuideInviteState =
      inv.redeemed_at != null ? 'used'
        : inv.revoked_at != null ? 'revoked'
          : new Date(inv.expires_at) <= new Date() ? 'expired'
            : 'open'

    const { data: refusal } = await svc
      .from('audit_log')
      .select('new_data, changed_at')
      .eq('table_name', 'guide_invites')
      .eq('operation', 'REDEEM_REFUSED')
      .eq('record_id', inv.id)
      .order('changed_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    const rawReason = (refusal?.new_data as { reason?: unknown } | null)?.reason
    const reason = INVITE_REFUSAL_REASONS.find(r => r === rawReason)

    invite = {
      id: inv.id,
      email: inv.email,
      state,
      createdAt: inv.created_at,
      expiresAt: inv.expires_at,
      redeemedAt: inv.redeemed_at,
      revokedAt: inv.revoked_at,
      lastRefusal: reason != null && refusal?.changed_at != null ? { reason, at: refusal.changed_at } : null,
    }
  }

  let account: GuideAccountSummary['account'] = null
  let pushOn = false
  if (guide.user_id != null) {
    const [{ data: u }, { count }] = await Promise.all([
      svc.auth.admin.getUserById(guide.user_id),
      svc.from('guide_push_subscriptions').select('id', { count: 'exact', head: true }).eq('user_id', guide.user_id),
    ])
    account = { email: u.user?.email ?? null, linkedAt: invite?.state === 'used' ? invite.redeemedAt : null }
    pushOn = (count ?? 0) > 0
  }

  return {
    account,
    invite,
    legacyInviteEmail: guide.invite_email != null && guide.invite_email.trim() !== '' ? guide.invite_email.trim() : null,
    pushOn,
  }
}

// ─── Calendar ────────────────────────────────────────────────────────────────

export interface IssuedConnectLink {
  /** Goes into `/connect-calendar/<token>`. Shown once, never stored or logged. */
  token: string
  expiresAt: string
}

/** A one-time "Connect with your calendar" link; the database revokes the guide's unused one (D5). */
export async function issueCalendarConnectLink(guideId: string, actorId: string): Promise<IssuedConnectLink> {
  const { token, tokenHash } = generateCalendarConnectToken()
  const { data, error } = await createServiceClient()
    .rpc('issue_calendar_connect_link', { p_guide_id: guideId, p_token_hash: tokenHash, p_admin_id: actorId })
    .single()
  if (error != null || data == null) throw new Error(`issue_calendar_connect_link failed: ${error?.message ?? 'no row'}`)
  return { token, expiresAt: data.expires_at }
}

export interface CalendarStatus {
  provider: 'apple_ics' | 'google'
  host: string
  /** 'disconnected': Google refused the token (consent revoked); busy days stay until the guide disconnects. */
  status: 'ok' | 'error' | 'disconnected'
  connectedAt: string
  lastSyncedAt: string | null
  lastError: string | null
}

/** Calendar connection per guide. Host only — never the link or the token. */
export async function calendarStatusByGuide(guideIds: string[]): Promise<Map<string, CalendarStatus>> {
  const out = new Map<string, CalendarStatus>()
  if (guideIds.length === 0) return out
  const { data, error } = await createServiceClient()
    .from('guide_calendar_connections')
    .select('guide_id, provider, link_host, status, connected_at, last_synced_at, last_error')
    .in('guide_id', guideIds)
  if (error != null) throw new Error(`calendar status read failed: ${error.message}`)
  for (const row of data) {
    out.set(row.guide_id, {
      provider: row.provider === 'google' ? 'google' : 'apple_ics',
      host: row.link_host,
      status: row.status === 'error' || row.status === 'disconnected' ? row.status : 'ok',
      connectedAt: row.connected_at,
      lastSyncedAt: row.last_synced_at,
      lastError: row.last_error,
    })
  }
  return out
}
