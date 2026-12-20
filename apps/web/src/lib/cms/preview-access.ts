/**
 * Who may open a CMS preview: an admin signed in here, or the holder of a signed link from the new
 * panel (FA-A.30) — for the one page the link names, until it expires. Null = the route answers 404.
 *
 * Server only. The reads check again (`authorizePreview`): an admin's session, or the link's page.
 */
import { isAdminRequest } from '@fa/db/auth/guards'
import { verifyPreviewToken, type PreviewGrant } from '@fa/db/cms/preview-link'
import { panelSiteSecret } from '@fa/db/cms/shared-secret'
import { PREVIEW_PARAM } from '@fa/db/shared/cms/preview'

type Query = Record<string, string | string[] | undefined>
/** A preview route's `searchParams`. */
export type PreviewQuery = Promise<Query>

type PreviewAccess = { link: { token: string; grant: PreviewGrant } | null }

export async function previewAccess(query: Query | undefined): Promise<PreviewAccess | null> {
  const token = query?.[PREVIEW_PARAM]
  if (typeof token === 'string') {
    const grant = verifyPreviewToken(panelSiteSecret(), token)
    if (grant != null) return { link: { token, grant } }
  }
  return (await isAdminRequest()) ? { link: null } : null
}
