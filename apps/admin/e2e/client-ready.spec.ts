/** "Guide sees this client" as tj and Krzychu use it (FA-A.34): a real browser, the real app, the local database. */
import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { clientForGuide } from '@fa/core/inquiries/guide-clients'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const db = createServiceClient()
let inquiries: Awaited<ReturnType<typeof createTestInquiries>>
let account: RoleTestUser
let tag = ''
let kari = ''
let ola = ''

test.beforeEach(async ({ page }, info) => {
  tag = `E2E ready ${info.workerIndex}-${Date.now()}`
  ;[kari, ola] = [randomUUID(), randomUUID()]
  account = await createRoleTestUser('guide')
  const { error } = await db.from('guides').insert([
    { id: kari, user_id: account.id, full_name: `Kari ${tag}`, country: 'Norway', slug: `e2e-${kari}` },
    { id: ola, user_id: null, full_name: `Ola ${tag}`, country: 'Norway', slug: `e2e-${ola}` },
  ])
  if (error != null) throw new Error(error.message)
  inquiries = await createTestInquiries([{ row: {
    angler_name: tag, status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z',
    requested_dates: ['early May'], internal_deal_total_eur: 2400, internal_commission_eur: 400, deal_currency: 'EUR',
  } }])
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/today')
})
test.afterEach(async () => {
  await inquiries.remove()
  await db.from('guides').delete().in('id', [kari, ola])
  await account.remove()
})

const section = (page: Page) => page.getByRole('region', { name: 'Guide sees this client' })
const nbsp = (text: string) => text.replaceAll('_', '\u00a0')

test('three marks on the list, filled in there, end with "Visible to"', async ({ page }) => {
  const id = inquiries.ids[0]
  await page.goto(`/inquiries?tab=closed&q=${encodeURIComponent(tag)}`)
  const row = page.locator(`[data-inquiry="${id}"]`)
  const marks = row.locator('[data-mark]')
  await expect(marks).toHaveCount(3)
  await expect(row.getByRole('button', { name: 'Set amount' })).toBeDisabled()

  await row.getByRole('button', { name: 'Choose guide' }).click()
  await row.getByLabel('Guide', { exact: true }).selectOption(kari)
  await row.getByRole('button', { name: 'Save' }).click()
  await expect(marks).toHaveCount(2)

  await row.getByRole('button', { name: 'Set dates' }).click()
  await row.getByLabel('First day').fill('2027-05-06')
  await row.getByLabel('Last day').fill('2027-05-09')
  await row.getByRole('button', { name: 'Save' }).click()
  await expect(marks).toHaveCount(1)
  expect(await clientForGuide(kari, id)).toBeNull()

  // Only a suggestion until it is saved: the stored total without the commission.
  await row.getByRole('button', { name: 'Set amount' }).click()
  await expect(row.getByLabel('Amount for the guide')).toHaveValue('2000')
  await row.getByRole('button', { name: 'Save' }).click()
  await expect(marks).toHaveCount(0)
  await expect(page).toHaveURL(/\/inquiries\?/) // nothing in the forms opened the card

  await page.goto(`/inquiries/${id}?tab=offer`)
  await expect(section(page)).toContainText(`Visible to Kari ${tag}`)
  await expect(section(page)).toContainText('6–9 May 2027')
  expect(await clientForGuide(kari, id)).toMatchObject({ start: '2027-05-06', end: '2027-05-09', voucher: false, amountCents: 200000 })
})

test('on the card: a voucher, lines that must add up, dates later, and a change of guide', async ({ page }) => {
  const id = inquiries.ids[0]
  await page.goto(`/inquiries/${id}?tab=offer`)
  const card = section(page)
  await expect(card).toContainText('Not yet: no guide assigned, confirm dates, set guide amount')
  await expect(card).toContainText('client asked for “early May”')

  await card.getByRole('button', { name: 'Choose guide' }).click()
  await card.getByLabel('Guide', { exact: true }).selectOption(kari)
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card).toContainText('Not yet: confirm dates, set guide amount')

  await card.getByRole('button', { name: 'No dates: voucher' }).click()
  await card.getByRole('button', { name: 'Yes, no dates' }).click()
  await expect(card).toContainText('No dates · voucher')

  await card.getByRole('button', { name: 'Set amount' }).click()
  await card.getByRole('button', { name: '+ Add line' }).click()
  await card.getByLabel('Line 1: name').fill('Guiding, 4 days')
  await card.getByLabel('Line 1: amount').fill('1500')
  await card.getByRole('button', { name: '+ Add line' }).click()
  await card.getByLabel('Line 2: name').fill('Boat')
  await card.getByLabel('Line 2: amount').fill('400')
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card.getByRole('alert')).toHaveText(nbsp('The lines add up to EUR_1_900, the amount is EUR_2_000'))
  await card.getByLabel('Line 1: amount').fill('1600')
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card).toContainText(`Visible to Kari ${tag}`)
  await expect(card.getByRole('list', { name: 'Lines of the amount' })).toContainText('Boat')
  expect(await clientForGuide(kari, id)).toMatchObject({ voucher: true, start: null, end: null })

  await card.getByRole('button', { name: 'Set dates' }).click()
  await card.getByLabel('First day').fill('2027-05-06')
  await card.getByLabel('Last day').fill('2027-05-09')
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card).toContainText('6–9 May 2027')
  await expect(card).not.toContainText('voucher')
  expect(await clientForGuide(kari, id)).toMatchObject({ voucher: false, start: '2027-05-06' })

  // Another guide: the amount has to be confirmed again; the earlier one stands in the fields.
  await card.getByRole('button', { name: 'Change', exact: true }).click()
  await card.getByLabel('Guide', { exact: true }).selectOption(ola)
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card).toContainText('Not yet: set guide amount')
  await card.getByRole('button', { name: 'Set amount' }).click()
  await expect(card.getByLabel('Line 2: name')).toHaveValue('Boat')
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card).toContainText(`Visible once Ola ${tag} has an account`)

  await page.goto(`/inquiries/${id}?tab=history`)
  const history = page.getByRole('table', { name: 'History' })
  for (const text of [`Guide assigned: Kari ${tag}`, `Guide changed: Ola ${tag}`, 'No dates allowed: voucher', 'Guide amount set']) await expect(history).toContainText(text)
})
