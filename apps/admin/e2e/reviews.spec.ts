/**
 * Client reviews from the new panel to the public site (FA-A.39): a real browser signed in as staff, both
 * apps, the local database and storage. The country is Finland: no other test and no seed row has a review there.
 */
import { expect, test, type Page } from '@playwright/test'
import sharp from 'sharp'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'

const SITE = process.env.E2E_SITE_URL ?? ''
const db = createServiceClient()
const STAMP = Date.now()
const SURNAME = `Secret${STAMP}`
/** An offer of the seed in Finland without reviews of its own: there a client review stands with its photo and source. */
const OFFER = `${SITE}/experiences/fishing-finnish-lapland-janne`
const TRUSTPILOT = 'https://www.trustpilot.com/reviews/0123456789abcdef'

let client: Awaited<ReturnType<typeof createTestInquiries>>
test.beforeAll(async () => {
  client = await createTestInquiries([{ row: { angler_name: `Zofia ${SURNAME}`, angler_country: 'PL', trip_country: 'Finland' } }])
})
test.afterAll(async () => {
  const { data } = await db.from('testimonials').delete().like('quote', `%${STAMP}%`).select('id, photo_url')
  for (const row of data ?? []) {
    await db.from('audit_log').delete().eq('record_id', row.id)
    const file = row.photo_url?.split('/guide-photos/')[1]
    if (file != null) await db.storage.from('guide-photos').remove([file])
  }
  await client.remove()
})
test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/today')
})

const save = async (page: Page) => {
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForURL('**/reviews')
}
const row = (page: Page, text: string) => page.getByRole('list', { name: 'Reviews' }).getByRole('listitem').filter({ hasText: text })

test('a Trustpilot review with a photo and a client, a direct one, their order, and a client who is gone', async ({ page, context }) => {
  const first = `Three grayling before lunch ${STAMP}`
  const second = `The quietest river I know ${STAMP}`

  await page.goto('/reviews')
  await page.getByRole('link', { name: 'New review' }).click()
  await page.getByRole('textbox', { name: 'Review', exact: true }).fill(first)
  await page.getByRole('searchbox', { name: 'Client' }).fill(SURNAME)
  await page.getByRole('button', { name: new RegExp(`Choose Zofia ${SURNAME}`) }).click()
  // The first name only; the country and the trip come along and stay open to a correction.
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Zofia')
  await expect(page.getByLabel('Country')).toHaveValue('PL')
  await expect(page.getByLabel('Trip')).toHaveValue('Finland')
  await page.getByLabel('Rating').selectOption('5')
  const portrait = await sharp({ create: { width: 600, height: 900, channels: 3, background: '#0A2E4D' } }).jpeg().toBuffer()
  await page.getByLabel('Photo: file').setInputFiles({ name: 'fish.jpg', mimeType: 'image/jpeg', buffer: portrait })
  await expect(page.getByAltText('Photo now')).toBeVisible()
  await expect(page.getByLabel('Show on the website')).toBeDisabled()
  await page.getByLabel('The client agreed that we use this photo and text').check()
  await page.getByLabel('Show on the website').check()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Paste the Trustpilot link first.')).toBeVisible()
  await page.getByLabel('Trustpilot link').fill('https://trustpilot.com.evil.example/x')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(/needs its link on trustpilot\.com/)).toBeVisible()
  await page.getByLabel('Trustpilot link').fill(TRUSTPILOT)
  await save(page)
  await expect(row(page, first)).toContainText(`Zofia ${SURNAME}`)

  await page.getByRole('link', { name: 'New review' }).click()
  await page.getByLabel('Sent to us directly').check()
  await expect(page.getByLabel('Trustpilot link')).toHaveCount(0)
  await page.getByRole('textbox', { name: 'Review', exact: true }).fill(second)
  await page.getByLabel('Name', { exact: true }).fill('Bo')
  await page.getByLabel('Trip').selectOption('Finland')
  await page.getByLabel('The client agreed that we use this photo and text').check()
  await page.getByLabel('Show on the website').check()
  await save(page)
  await expect(row(page, second)).toContainText('No client')

  const visitor = await context.newPage()
  const banner = visitor.locator('[data-block="testimonial"]')
  await visitor.goto(OFFER)
  await expect(banner).toContainText(first)
  await expect(banner).toContainText('Zofia, Poland')
  await expect(banner.getByRole('link', { name: /Read on Trustpilot/ })).toHaveAttribute('href', TRUSTPILOT)
  await expect(banner.locator('figure')).toHaveAttribute('data-photo-layout', 'vertical')
  // Which client it is about is said nowhere in what the visitor gets.
  for (const url of [OFFER, `${SITE}/finland`]) {
    const html = await (await fetch(url, { cache: 'no-store' })).text()
    expect(html, url).toContain(first)
    for (const secret of [SURNAME, client.ids[0], 'inquiry_id', 'consent_confirmed']) expect(html, url).not.toContain(secret)
  }

  await row(page, second).getByRole('button', { name: 'Move up' }).click()
  await expect.poll(async () => {
    const texts = await page.getByRole('list', { name: 'Reviews' }).getByRole('listitem').allTextContents()
    return texts.findIndex(text => text.includes(second)) < texts.findIndex(text => text.includes(first))
  }).toBe(true)
  await visitor.reload()
  await expect(banner).toContainText(second)
  await expect(banner.getByTestId('testimonial-direct')).toBeVisible()

  await client.remove()
  await page.reload()
  await expect(row(page, first)).toContainText('No client')
})
