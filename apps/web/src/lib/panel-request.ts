/**
 * A request from the new panel, a separate deployment without a Stripe or Anthropic key (FA-A.23,
 * FA-A.26): `Authorization: Bearer <PANEL_SITE_SECRET>`, compared as /api/deposit-link-off does. The
 * person who clicked is named in the body and must be a member of the team. SERVER-ONLY.
 */
import { createServiceClient } from '@fa/db/server'
import { panelSiteSecret, sameSecret } from '@fa/db/cms/shared-secret'

export const panelAnswer = (status: number, body: object) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })

export function fromPanel(req: Request): boolean {
  const secret = panelSiteSecret()
  const given = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1]
  return secret != null && given != null && sameSecret(given, secret)
}

/** True when the id is a person of the team (role admin or staff), as requireStaff() asks. */
export async function isTeamMember(userId: string): Promise<boolean> {
  const { data } = await createServiceClient().from('profiles').select('role').eq('id', userId).maybeSingle()
  return data?.role === 'admin' || data?.role === 'staff'
}
