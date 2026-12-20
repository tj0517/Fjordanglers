/** The Inquiries list as tj and Krzychu open it (FA-A.22): a real browser, the real app, the local database. */
import { expect, test } from '@playwright/test'
import { createTestInquiries } from '@fa/db/testing/inquiries'

// One after the other: each of them needs its own new inquiry to be the newest one.
test.describe.configure({ mode: 'default' })

let inquiries: Awaited<ReturnType<typeof createTestInquiries>>
let tag = ''

test.beforeEach(async ({ page }, info) => {
  tag = `E2E ${info.workerIndex}-${Date.now()}`
  const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString()
  inquiries = await createTestInquiries([
    { row: { angler_name: `${tag} Talking`, status: 'qualifying', trip_country: 'Chile' }, messages: [{ who: 'client', at: minutesAgo(0), body: 'We are three now' }] },
    // A minute in the future, so that it stays first whatever the other tests create meanwhile.
    { row: { angler_name: `${tag} New`, status: 'new', message: 'Is February ok?', created_at: minutesAgo(-1) } },
    { row: { angler_name: `${tag} Postponed`, status: 'postponed', postponed_from: 'qualifying', postponed_until: '2027-03-01' } },
    { row: { angler_name: `${tag} Closed`, status: 'lost' } },
  ])
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/inquiries')
})
test.afterEach(async () => { await inquiries.remove() })

test('a new inquiry is first; postponed and closed ones are only in their sections', async ({ page }) => {
  const row = (index: number) => page.locator(`[data-inquiry="${inquiries.ids[index]}"]`)
  const main = page.getByRole('region', { name: 'Open inquiries' })
  await expect(main.locator('[data-inquiry]').first()).toHaveAttribute('data-inquiry', inquiries.ids[1])
  await expect(row(1)).toContainText('Client: “Is February ok?”')
  await expect(main.locator(`[data-inquiry="${inquiries.ids[0]}"]`)).toBeVisible()

  for (const [index, section, text] of [[2, /^Postponed \(/, 'returns 1 Mar 2027'], [3, /^Closed \(/, 'Lost']] as const) {
    await expect(main.locator(`[data-inquiry="${inquiries.ids[index]}"]`)).toHaveCount(0)
    await expect(row(index)).toBeHidden()
    await page.locator('summary').filter({ hasText: section }).click()
    await expect(row(index)).toBeVisible()
    await expect(row(index)).toContainText(text)
  }
})

test('search and filters narrow every section and stay in the address', async ({ page }) => {
  await page.getByLabel('Search by name or e-mail').fill(tag)
  await expect(page.locator('[data-inquiry]')).toHaveCount(4)
  await expect(page.getByText('Postponed (1)')).toBeVisible()
  await expect(page.getByText('Closed (1)')).toBeVisible()

  await page.getByRole('button', { name: 'Waiting for us' }).click()
  await expect(page.locator('[data-inquiry]')).toHaveCount(2)
  await page.getByLabel('Country').selectOption('Chile')
  await expect(page.locator('[data-inquiry]')).toHaveCount(1)
  await expect(page.getByText('Closed (0)')).toBeVisible()

  await page.reload()
  await expect(page.locator('[data-inquiry]')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Waiting for us' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('Phase').selectOption('Lost')
  await expect(page.getByText('No inquiries')).toBeVisible()
})
