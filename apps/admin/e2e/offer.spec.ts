/**
 * The offer on the inquiry card as Krzychu uses it (FA-A.26): draft, edit, check and create
 * the payment link (FA-A.46), Copy. A real
 * browser, the real panel and site, the local database; Stripe and the AI are the site's local fakes
 * (PROVIDERS_DEV_FAKE, playwright.config.ts).
 */
import { expect, test, type Locator } from '@playwright/test'
import { addPriceEntry, correctPriceEntry, withdrawPriceEntry } from '@fa/db/guides/price-list'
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
  await page.waitForURL('**/today')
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

  // The step to check the link (FA-A.46): filled in, a click takes the whole amount, the third one follows.
  await offer.getByRole('button', { name: 'Create Link' }).click()
  const step = offer.getByRole('form', { name: 'Payment link' })
  const field = (name: string) => step.getByRole('textbox', { name, exact: true })
  await expect(field('To the guide')).toHaveValue('2,970')
  await expect(field('Deposit')).toHaveValue('830')
  await expect(field('Client price')).toHaveValue('3,800')
  await expect(field('Product name')).toHaveValue('Guided fishing trip in New Zealand — 10–12 Feb 2027')
  await expect(field('Description')).toHaveValue('FjordAnglers booking & curation fee. The trip balance is paid directly to your guide after arrival.')
  await field('Client price').click()
  await page.keyboard.type('2900')
  await expect(step.getByRole('alert')).toContainText('so that a deposit is left')
  await expect(step.getByRole('button', { name: 'Create Link' })).toBeDisabled()
  await field('Deposit').click()
  await page.keyboard.type('1,000')
  await expect(field('Client price')).toHaveValue('3,970')
  await expect(field('To the guide')).toHaveValue('2,970')
  const stored = () => createServiceClient().from('inquiries').select('status, deposit_amount_cents, deposit_currency, deposit_payment_link_id').eq('id', inquiries.ids[0]).single()
  expect((await stored()).data).toMatchObject({ status: 'qualifying', deposit_amount_cents: 83_000, deposit_payment_link_id: null })
  await step.getByRole('button', { name: 'Create Link' }).click()
  const link = offer.getByRole('textbox', { name: 'Payment link', exact: true })
  await expect(link).toHaveValue(/^https:\/\/buy\.stripe\.test\/plink_fake/)
  await offer.getByRole('button', { name: 'Copy' }).click()
  await expect(offer.getByRole('button', { name: 'Copied' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await link.inputValue())

  expect((await stored()).data).toMatchObject({ status: 'awaiting_payment', deposit_amount_cents: 100_000, deposit_currency: 'NZD' })
  await expectAmounts(offer, '3,970 NZD', '1,000 NZD', '2,970 NZD')

  // Only the text: the same address. Another deposit: the step says the link is replaced, and it is.
  const first = await link.inputValue()
  await offer.getByRole('button', { name: 'Change Link' }).click()
  await field('Product name').fill('Trout fishing in Southland')
  await expect(step).toContainText('The link keeps its address.')
  await step.getByRole('button', { name: 'Save' }).click()
  await expect(link).toHaveValue(first)
  await offer.getByRole('button', { name: 'Change Link' }).click()
  await expect(field('Product name')).toHaveValue('Trout fishing in Southland')
  await field('Deposit').click()
  await page.keyboard.type('1100')
  await expect(step).toContainText('the present link will be switched off and a new one created')
  await step.getByRole('button', { name: 'Replace Link' }).click()
  await expect(link).toHaveValue(/^https:\/\/buy\.stripe\.test\/plink_fake/)
  await expect(link).not.toHaveValue(first)

  // An edit of the dates alone keeps the amounts set by hand, and the link.
  const second = await link.inputValue()
  await offer.getByRole('button', { name: 'Edit' }).click()
  const kept = offer.locator('[data-kept]')
  await expect(kept).toHaveText('Saved amounts are kept: client price 4,070 NZD, to the guide 2,970 NZD. The price list now gives: client price 3,960 NZD, to the guide 2,970 NZD.')
  // Not said once the amounts would be computed again.
  await offer.getByRole('textbox', { name: 'Days', exact: true }).fill('2')
  await expect(kept).toHaveCount(0)
  await offer.getByRole('textbox', { name: 'Days', exact: true }).fill('3')
  await expect(kept).toBeVisible()
  await offer.getByRole('textbox', { name: 'First day', exact: true }).fill('2027-02-11')
  await offer.getByRole('textbox', { name: 'Last day', exact: true }).fill('2027-02-13')
  await offer.getByRole('button', { name: 'Save' }).click()
  await expect(offer).toContainText('11–13 Feb 2027')
  await expectAmounts(offer, '4,070 NZD', '1,100 NZD', '2,970 NZD')
  await expect(link).toHaveValue(second)

  // The price is corrected (a new entry), then withdrawn: said, and the dates can still be changed.
  const corrected = await correctPriceEntry({ guideId: guide.id, entryId, actorId: STAFF, entry: { name: 'Full day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: 120_000 }] } })
  await page.reload()
  await offer.getByRole('button', { name: 'Edit' }).click()
  await expect(kept).toContainText('The price list now gives: client price 4,320 NZD, to the guide 3,240 NZD.')
  await withdrawPriceEntry(corrected, STAFF)
  await page.reload()
  await offer.getByRole('button', { name: 'Edit' }).click()
  await expect(kept).toHaveText('Saved amounts are kept: client price 4,070 NZD, to the guide 2,970 NZD. The price list no longer has this item for this trip.')
  await offer.getByRole('textbox', { name: 'First day', exact: true }).fill('2027-02-12')
  await offer.getByRole('textbox', { name: 'Last day', exact: true }).fill('2027-02-14')
  await offer.getByRole('button', { name: 'Save' }).click()
  await expect(offer).toContainText('12–14 Feb 2027')
  await expectAmounts(offer, '4,070 NZD', '1,100 NZD', '2,970 NZD')
})
