/**
 * A reply from the inquiry card (FA-A.24): hint → Generate draft → edit → Send by e-mail or SMS. A real
 * browser, the real panel and site, the local database; the AI and Twilio are the site's local fakes and
 * Resend is RESEND_DEV_FAKE (playwright.config.ts): nothing leaves the machine.
 */
import { expect, test, type Page } from '@playwright/test'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'

let inquiries: Awaited<ReturnType<typeof createTestInquiries>>
const db = createServiceClient()

test.beforeEach(async ({ page }) => {
  const stamp = Date.now()
  inquiries = await createTestInquiries([
    { row: { angler_name: `E2E reply ${stamp}`, angler_phone: '+1 415 555 0177', message: 'Two of us, March?' } },
    { row: { angler_name: `E2E reply PL ${stamp}`, angler_phone: '+48 601 234 567', message: 'Hello' } },
  ])
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/today')
})
test.afterEach(async () => { await inquiries.remove() })

async function generateAndSend(page: Page, channel: 'e-mail' | 'SMS (USA/Canada only)', edited: string) {
  const reply = page.getByRole('region', { name: 'Reply' })
  await reply.getByRole('radio', { name: channel }).check()
  await reply.getByRole('textbox', { name: 'Hint' }).fill('give the price for 2 people, ask about dates')
  await reply.getByRole('button', { name: 'Generate draft' }).click()
  const draft = reply.getByRole('textbox', { name: 'Message' })
  await expect(draft).toHaveValue(/asked for: give the price for 2 people, ask about dates/)
  await draft.fill(edited)
  await reply.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByRole('region', { name: 'Conversation' })).toContainText(edited)
  await expect(draft).toHaveValue('')
}

async function stored(id: string) {
  const { data: messages } = await db.from('messages').select('id, channel, status, body').eq('inquiry_id', id).neq('status', 'draft')
  const { data: events } = await db.from('inquiry_events').select('channel, message_id').eq('inquiry_id', id).eq('type', 'message.sent')
  return { messages: messages ?? [], events: events ?? [] }
}

test('e-mail (the default) and SMS: each is stored with its event and shows in the thread', async ({ page }) => {
  const id = inquiries.ids[0]
  await page.goto(`/inquiries/${id}`)
  await expect(page.getByRole('region', { name: 'Reply' }).getByRole('radio', { name: 'e-mail' })).toBeChecked()

  await generateAndSend(page, 'e-mail', 'Hi, 2 anglers cost 1,400 NZD. Which dates?')
  await generateAndSend(page, 'SMS (USA/Canada only)', 'Hi! 1,400 NZD for 2. Dates?')

  const { messages, events } = await stored(id)
  expect(messages.map(m => `${m.channel}:${m.status}:${m.body}`).sort()).toEqual([
    'email:sent:Hi, 2 anglers cost 1,400 NZD. Which dates?', 'sms:sent:Hi! 1,400 NZD for 2. Dates?',
  ])
  expect(events.map(e => e.channel).sort()).toEqual(['email', 'sms'])
  expect(new Set(events.map(e => e.message_id))).toEqual(new Set(messages.map(m => m.id)))
})

test('SMS is disabled with its reason for a number that is not +1; switching the channel needs a new draft', async ({ page }) => {
  await page.goto(`/inquiries/${inquiries.ids[1]}`)
  const reply = page.getByRole('region', { name: 'Reply' })
  await expect(reply.getByRole('radio', { name: 'SMS (USA/Canada only)' })).toBeDisabled()
  await expect(reply).toContainText('SMS goes only to numbers saved with +1 (USA/Canada).')

  await page.goto(`/inquiries/${inquiries.ids[0]}`)
  await reply.getByRole('button', { name: 'Generate draft' }).click()
  await expect(reply.getByRole('textbox', { name: 'Message' })).not.toHaveValue('')
  await reply.getByRole('radio', { name: 'SMS (USA/Canada only)' }).check()
  await expect(reply.getByRole('button', { name: 'Send' })).toBeDisabled()
  await expect(reply).toContainText('The draft was written for e-mail. Generate it again to send by SMS.')
})
