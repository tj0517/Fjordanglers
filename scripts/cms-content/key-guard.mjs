/**
 * FA-7.15 — the export may read production only with the publishable key (tj 2026-12-15). This
 * module decides, before any request is built, whether a key is one the export may use.
 *
 * Accepted: a new-style publishable key (`sb_publishable_…`), or a legacy JWT whose `role` claim
 * is `anon`. Refused: a secret key (`sb_secret_…`), a JWT with any other role (`service_role`),
 * and anything else. The key itself is never printed — only the reason.
 */

/** @param {string} key @returns {{ ok: true } | { ok: false, reason: string }} */
export function checkPublicKey(key) {
  if (typeof key !== 'string' || key.trim() === '') return { ok: false, reason: 'no key given' }
  const k = key.trim()
  if (k.startsWith('sb_secret_')) return { ok: false, reason: 'this is a secret key (sb_secret_…); the export runs only with the publishable key' }
  if (k.startsWith('sb_publishable_')) return { ok: true }
  const parts = k.split('.')
  if (parts.length === 3) {
    let role = null
    try {
      role = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).role ?? null
    } catch {
      return { ok: false, reason: 'the key looks like a JWT but its payload cannot be read' }
    }
    if (role === 'anon') return { ok: true }
    return { ok: false, reason: `this JWT has role "${String(role)}"; the export runs only with the publishable (anon) key` }
  }
  return { ok: false, reason: 'not a publishable key (expected sb_publishable_…)' }
}
