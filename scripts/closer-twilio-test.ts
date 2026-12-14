/**
 * FA-S.02 — the Twilio adapter against Twilio's TEST credentials. Nothing is delivered: Twilio's
 * test account accepts the request, validates it and returns a fake message SID, never sending.
 *
 *   TWILIO_TEST_ACCOUNT_SID / TWILIO_TEST_AUTH_TOKEN  (Console → Account → API keys & tokens → Test credentials)
 *
 *   pnpm closer:twilio-test
 *
 * Refuses live credentials (a test SID is never the live TWILIO_ACCOUNT_SID). Prints outcomes
 * only — no SID, token or full number.
 */

import { twilioSmsAdapter } from '../src/lib/channels/sms'

const MAGIC_FROM = '+15005550006'   // Twilio's test "valid sender"

const sid = process.env.TWILIO_TEST_ACCOUNT_SID
const token = process.env.TWILIO_TEST_AUTH_TOKEN
if (sid == null || sid === '' || token == null || token === '') {
  console.error('TWILIO_TEST_ACCOUNT_SID and TWILIO_TEST_AUTH_TOKEN are not set (.env.local). Nothing sent.')
  process.exit(2)
}
if (sid === process.env.TWILIO_ACCOUNT_SID) {
  console.error('TWILIO_TEST_ACCOUNT_SID equals the live TWILIO_ACCOUNT_SID — refusing. Use the test credentials.')
  process.exit(2)
}

const sms = twilioSmsAdapter({ accountSid: sid, authToken: token, from: MAGIC_FROM })

const cases: { name: string; to: string; expect: 'ok' | 'refused' | 'twilio_error' }[] = [
  { name: 'US number',                       to: '+14155552671', expect: 'ok' },
  { name: 'Canadian number',                 to: '+16135550123', expect: 'ok' },
  { name: 'Polish number (not US/CA)',       to: '+48600100200', expect: 'refused' },
  { name: 'Twilio magic "invalid number"',   to: '+15005550001', expect: 'twilio_error' },
]

async function main(): Promise<number> {
let failed = 0
for (const c of cases) {
  let got: string
  try {
    const r = await sms.send({ to: c.to, body: 'FA-S.02 test credentials — never delivered.' })
    got = r.externalId != null && r.externalId.startsWith('SM') ? 'ok' : `ok but no SM sid`
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    got = msg.includes('not a US/Canadian number') ? 'refused' : 'twilio_error'
    if (got === 'twilio_error') console.log(`   ${msg}`)
  }
  const pass = got === c.expect
  if (!pass) failed++
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${c.name}: ${got} (expected ${c.expect})`)
}
return failed
}

void main().then(failed => process.exit(failed === 0 ? 0 : 1))
