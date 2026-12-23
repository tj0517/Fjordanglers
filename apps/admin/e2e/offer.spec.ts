/**
 * The offer on the inquiry card as Krzychu uses it (FA-A.26): draft, edit, Create Link, Copy. A real
 * browser, the real panel and site, the local database; Stripe and the AI are the site's local fakes
 * (PROVIDERS_DEV_FAKE, playwright.config.ts).
 */
import { expect, test, type Locator } from '@playwright/test'
import { addPriceEntry } from '@fa/db/guides/price-list'
import { createServiceClient } from '@fa/db/server'
import { createTestGuide, type TestGuide } from '@fa/db/testing/guide-facts'
import { createTestInquiries } from '@fa/db/testing/inquiries'

const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
let guide: TestGuide
let entryId = ''
let inquiries: Awaited<ReturnType<typeof createTestInquiries>>

test.beforeEach(async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  guide = await createTestGuide(`E2E Josh ${info.workerIndex}-${Date.now()}`)
  entryId = await addPriceEntry({ guideId: guide.id, actorId: STAFF, entry: { name: 'Full day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: 110_000 }] } })
  inquiries = await createTestInquiries([{ row: { angler_name: `E2E offer ${Date.now()}`, status: 'qualifying', party_size: 2, trip_country: 'New Zealand', assigned_guide_id: guide.id } }])
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/inquiries')
})
test.afterEach(async () => {
  await createServiceClient().from('offers').delete().eq('inquiry_id', inquiries.ids[0])
  await inquiries.remove()
  await guide.remove()
})

/** The three amounts of the offer, each in its own tile. */
async function expectAmounts(offer: Locator, client: string, deposit: string, guideAmount: string) {
  for (const [label, amount] of [['Client price', client], ['Deposit', deposit], ['To the guide', guideAmount]]) {
    await expect(offer.locator(`[data-tile="${label}"]`)).toContainText(amount)
  }
}

test('draft, edit, Create Link, Copy', async ({ page }) => {
  await page.goto(`/inquiries/${inquiries.ids[0]}?tab=offer`)
  const offer = page.getByRole('region', { name: 'Offer', exact: true })
  await expect(offer).toContainText('No offer yet.')

  // The AI found nothing it was sure of: the form opens for a person to fill.
  await offer.getByRole('button', { name: 'Draft offer' }).click()
  await offer.getByRole('combobox', { name: 'Guide' }).selectOption(guide.id)
  await offer.getByRole('combobox', { name: 'Price-list item' }).selectOption(entryId)
  await offer.getByRole('textbox', { name: 'Anglers', exact: true }).fill('2')
  await offer.getByRole('textbox', { name: 'Days', exact: true }).fill('3')
  await offer.getByRole('textbox', { name: 'First day', exact: true }).fill('2027-02-10')
  await offer.getByRole('textbox', { name: 'Last day', exact: true }).fill('2027-02-12')
  await offer.getByRole('button', { name: 'Save' }).click()
  await expect(offer).toContainText(`Guide: ${guide.name} · Full day × 3 days · 2 anglers · 10–12 Feb 2027`)
  await expectAmounts(offer, '3,960 NZD', '990 NZD', '2,970 NZD')

  // A lower client price: the guide keeps his amount, the deposit takes the difference.
  await offer.getByRole('button', { name: 'Edit' }).click()
  await offer.getByRole('textbox', { name: 'Client price (optional)', exact: true }).fill('3800')
  await offer.getByRole('button', { name: 'Save' }).click()
  await expectAmounts(offer, '3,800 NZD', '830 NZD', '2,970 NZD')

  await offer.getByRole('button', { name: 'Create Link' }).click()
  const link = offer.getByRole('textbox', { name: 'Payment link', exact: true })
  await expect(link).toHaveValue(/^https:\/\/buy\.stripe\.test\/plink_fake/)
  await offer.getByRole('button', { name: 'Copy' }).click()
  await expect(offer.getByRole('button', { name: 'Copied' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await link.inputValue())

  const { data } = await createServiceClient().from('inquiries').select('status, deposit_amount_cents, deposit_currency').eq('id', inquiries.ids[0]).single()
  expect(data).toEqual({ status: 'awaiting_payment', deposit_amount_cents: 83_000, deposit_currency: 'NZD' })
})
