/**
 * The panel says which client mails go out today (`sentNow`). Two facts in code decide that, and
 * this test fails when one of them changes without the other (FA-7.19).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EMAIL_TEMPLATE_INFO } from '@fa/db/shared/email-templates/templates'

const SRC = join(__dirname, '..')

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'node_modules' ? [] : sources(path)
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []
  })
}

describe('sentNow', () => {
  it('"Inquiry received" goes out from the form route', () => {
    expect(EMAIL_TEMPLATE_INFO.inquiry_received_angler.sentNow).toBe(true)
    expect(readFileSync(join(SRC, 'app/api/inquiries/route.ts'), 'utf8')).toContain('sendInquiryReceivedAnglerEmail(')
  })

  it('"Deposit confirmed" follows POST_DEPOSIT_PARTY_EMAILS_ENABLED in the Stripe webhook', () => {
    const route = readFileSync(join(SRC, 'app/api/webhooks/stripe-deposit/route.ts'), 'utf8')
    const flag = /const POST_DEPOSIT_PARTY_EMAILS_ENABLED: boolean = (true|false)/.exec(route)?.[1]
    expect(flag).toBeDefined()
    expect(EMAIL_TEMPLATE_INFO.deposit_confirmed_angler.sentNow).toBe(flag === 'true')
  })

  it('"Deposit link" is sent only by sendDepositLink — and it counts as sent once a screen calls that action', () => {
    const callers = sources(SRC)
      .filter(path => !path.endsWith(join('actions', 'inquiries.ts')))
      .filter(path => /\bsendDepositLink\(/.test(readFileSync(path, 'utf8')))
    expect(EMAIL_TEMPLATE_INFO.deposit_link_angler.sentNow).toBe(callers.length > 0)
  })
})
