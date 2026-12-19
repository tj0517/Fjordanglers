/**
 * The one-click preview of the new panel (FA-A.30): a signed link to ONE page that works for a short
 * time without a session on the public site. Whoever holds it in that time can open it (tj 2026-12-19).
 *
 *   signPreviewToken     the panel, after requireStaff(): page id + expiry + HMAC-SHA256
 *   verifyPreviewToken   the site: a `PreviewGrant` for that page, or null
 *   authorizePreview     what every preview read calls first: the grant's page only, else requireAdmin()
 *
 * The signature is keyed with the secret both apps share, over a fixed label: a token can be neither
 * moved to another page or a later hour, nor used where the secret itself is asked for (the refresh
 * route). No secret = no token is issued and none is accepted.
 *
 * Server only.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { requireAdmin } from '../auth/guards'

/** Long enough to read a page and scroll to its map; short enough for a link left in a chat. */
export const PREVIEW_LINK_MINUTES = 15

const LABEL = 'fa-cms-preview:v1'
const TOKEN = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.(\d{10})\.([A-Za-z0-9_-]{43})$/

declare const verified: unique symbol
/** Proof that a token was checked: only `verifyPreviewToken` makes one. */
export type PreviewGrant = { readonly pageId: string; readonly [verified]: true }

function signature(secret: string, pageId: string, expires: number): Buffer {
  return createHmac('sha256', secret).update(`${LABEL}:${pageId}:${expires}`).digest()
}

export function signPreviewToken(secret: string, pageId: string, now: Date = new Date()): string {
  const id = pageId.toLowerCase()
  const expires = Math.floor(now.getTime() / 1000) + PREVIEW_LINK_MINUTES * 60
  const token = `${id}.${expires}.${signature(secret, id, expires).toString('base64url')}`
  if (secret === '' || !TOKEN.test(token)) throw new Error('[signPreviewToken] no secret, or not a page id')
  return token
}

export function verifyPreviewToken(secret: string | null, token: unknown, now: Date = new Date()): PreviewGrant | null {
  if (secret == null || secret === '' || typeof token !== 'string') return null
  const [, pageId, expires, given] = TOKEN.exec(token) ?? []
  if (pageId == null || expires == null || given == null) return null
  const expected = signature(secret, pageId, Number(expires))
  const actual = Buffer.from(given, 'base64url')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
  const seconds = Number(expires) - now.getTime() / 1000
  // A longer life than the panel gives is not the panel's token.
  if (seconds <= 0 || seconds > PREVIEW_LINK_MINUTES * 60 + 60) return null
  return { pageId } as PreviewGrant
}

/** Which page the caller may preview: the link's own, or any for an admin. Throws for everyone else. */
export async function authorizePreview(grant: PreviewGrant | undefined): Promise<(pageId: string) => boolean> {
  if (grant != null) return pageId => pageId === grant.pageId
  await requireAdmin()
  return () => true
}
