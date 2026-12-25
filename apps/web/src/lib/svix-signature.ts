/**
 * The signature of a Resend webhook (svix): HMAC-SHA256 of "<id>.<timestamp>.<body>" under the endpoint's
 * secret. A call without all three headers, with another signature, or older or newer than five minutes is
 * refused: an old one may be a recorded call sent again. SERVER-ONLY.
 */
import { createHmac } from 'node:crypto'
import { sameSecret } from '@fa/db/cms/shared-secret'

const TOLERANCE_S = 5 * 60

export function isSvixSignatureValid(headers: Headers, body: string, secret: string, now = Date.now()): boolean {
  const id = headers.get('svix-id')
  const timestamp = headers.get('svix-timestamp')
  const signatures = headers.get('svix-signature')
  if (!id || !signatures || timestamp == null || !/^\d{1,12}$/.test(timestamp)) return false
  if (Math.abs(now / 1000 - Number(timestamp)) > TOLERANCE_S) return false

  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
  if (key.length === 0) return false
  const expected = `v1,${createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64')}`
  // While a secret is being changed the header carries one signature per secret.
  return signatures.split(' ').some(given => sameSecret(given, expected))
}
