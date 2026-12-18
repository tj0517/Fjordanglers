/**
 * Invite code shape (FA-M.08) without node:crypto, so the browser can use it too (FA-M.14: the
 * no-listing screen takes a pasted invite link). The code is 43 base64url characters.
 */

const CODE_RE = /^[A-Za-z0-9_-]{43}$/
const IN_LINK_RE = /\/invite\/([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/

/** True when the string has the shape of an invite code (cheap pre-filter before any lookup). */
export function isInviteCode(value: string): boolean {
  return CODE_RE.test(value)
}

/** The code from what a guide pasted — a full invite link (`…/invite/<code>`) or the bare code; else null. */
export function inviteCodeFromInput(input: string): string | null {
  const value = input.trim()
  if (isInviteCode(value)) return value
  return IN_LINK_RE.exec(value)?.[1] ?? null
}
