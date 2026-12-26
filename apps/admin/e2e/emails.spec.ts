/**
 * The Emails section as tj and Krzychu use it (FA-7.19): a real browser, the panel, the site beside
 * it (which renders the preview), the local database. No mail leaves: RESEND_DEV_FAKE.
 */
import { expect, test } from '@playwright/test'
import { createServiceClient } from '@fa/db/server'

const STAFF_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const KEY = 'inquiry_received_angler'
const db = createServiceClient()
const row = async () => (await db.from('email_templates').select('*').eq('key', KEY).single()).data!
const auditLines = async () => (await db.from('audit_log').select('id, operation, changed_by, old_data, new_data')
  .eq('table_name', 'email_templates').order('changed_at', { ascending: true })).data ?? []

// One mail's row is changed and put back: the tests of this file take turns.
test.describe.configure({ mode: 'serial' })

let before: Awaited<ReturnType<typeof row>>
let auditBefore: string[]

test.beforeEach(async ({ page }) => {
  before = await row()
  auditBefore = (await auditLines()).map(line => line.id)
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/today')
})
test.afterEach(async () => {
  await db.from('email_templates').upsert(before)
  const added = (await auditLines()).map(line => line.id).filter(id => !auditBefore.includes(id))
  if (added.length > 0) await db.from('audit_log').delete().in('id', added)
})

test('the list, the form and a preview that follows the form and the example client', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Mail', exact: true }).click()
  await page.getByRole('link', { name: 'Emails' }).first().click()
  await expect(page.getByRole('heading', { name: 'Emails', level: 1 })).toBeVisible()
  for (const title of ['Inquiry received', 'Deposit link', 'Deposit confirmed']) await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible()
  await expect(page.getByText('Not sent at the moment')).toHaveCount(2)
  await page.screenshot({ path: info.outputPath('emails-list.png'), fullPage: true })

  await page.getByRole('link', { name: /Inquiry received/ }).click()
  await expect(page.getByRole('heading', { name: 'Inquiry received', level: 1 })).toBeVisible()
  const mail = page.frameLocator('iframe[title="E-mail preview"]')
  await expect(mail.getByText('Thanks, William. Your Iceland trip is in good hands.')).toBeVisible()
  await expect(mail.locator('img[src*="email-hero-iceland-v2.jpg"]')).toBeVisible()
  await expect(page.getByText('Subject: Iceland, 12–15 August 2027: your inquiry is with us')).toBeVisible()
  await page.screenshot({ path: info.outputPath('emails-editor.png'), fullPage: true })

  // Typing changes the preview, without saving.
  await page.getByLabel('Heading', { exact: true }).fill('Got it, {firstName}. We are on it.')
  await expect(mail.getByText('Got it, William. We are on it.')).toBeVisible()
  await expect(page.getByText('Not saved yet')).toBeVisible()
  expect((await row()).heading).toBe(before.heading)

  // Another client: the country in the text and the subject follows; without a country no place is named.
  await page.getByLabel('Heading', { exact: true }).fill('Thanks, {firstName}. Your {country} trip is in good hands.')
  await page.getByRole('button', { name: 'New Zealand' }).click()
  await expect(mail.getByText('Thanks, William. Your New Zealand trip is in good hands.')).toBeVisible()
  await page.getByRole('button', { name: 'No country' }).click()
  await expect(mail.getByText('Thanks, William. Your trip is in good hands.')).toBeVisible()
  await expect(mail.locator('img[src*="email-hero-"]')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('emails-editor-no-country.png'), fullPage: true })
})

test('an unknown variable blocks saving, with a message; a good text is saved, audited and stays', async ({ page }, info) => {
  await page.goto(`/emails/${KEY}`)
  const intro = page.getByLabel('Text above the card')
  const good = await intro.inputValue()

  await intro.fill(`${good} See you, {foo}.`)
  await expect(page.getByText(/Unknown variable \{foo\}\. The variables are \{firstName\}/)).toBeVisible()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Not saved: correct the marked fields.')).toBeVisible()
  await page.screenshot({ path: info.outputPath('emails-unknown-variable.png'), fullPage: true })
  expect(await row()).toEqual(before)
  expect((await auditLines()).map(line => line.id)).toEqual(auditBefore)

  await intro.fill(`${good} Talk soon.`)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Saved. The next e-mail goes out with these texts.')).toBeVisible()
  await page.screenshot({ path: info.outputPath('emails-saved.png'), fullPage: true })

  const now = await row()
  expect(now.body).toContain('Talk soon.')
  expect(now.updated_by).toBe(STAFF_ID)
  const added = (await auditLines()).filter(line => !auditBefore.includes(line.id))
  expect(added).toHaveLength(1)
  expect(added[0]).toMatchObject({ operation: 'UPDATE', changed_by: STAFF_ID })
  expect((added[0].new_data as { body: string }).body).toContain('Talk soon.')

  await page.reload()
  await expect(page.getByLabel('Text above the card')).toHaveValue(`${good} Talk soon.`)
  await expect(page.frameLocator('iframe[title="E-mail preview"]').getByText('Talk soon.')).toBeVisible()
})

test('"Send test to me" sends what the preview shows and says so', async ({ page }) => {
  await page.goto(`/emails/${KEY}`)
  await expect(page.frameLocator('iframe[title="E-mail preview"]').getByText('Thanks, William.')).toBeVisible()
  await page.getByRole('button', { name: 'Send test to me' }).click()
  await expect(page.getByText('Sent to your address, as shown in the preview.')).toBeVisible()
})
