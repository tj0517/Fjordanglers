/** Locations as Krzychu uses them (FA-A.17): a real browser, the real app, the local database. */
import { expect, test, type Page } from '@playwright/test'
import { listLocations } from '@fa/db/locations/read'
import { proposeLocationField } from '@fa/db/locations/write'
import { COUNTRIES } from '@fa/db/shared/countries'
import { createTestGuide, type TestGuide } from '@fa/db/testing/guide-facts'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { TEST_STAFF, removeLocations } from '@fa/db/testing/locations'

const guides: TestGuide[] = []
const countryIds: string[] = []
let inquiries: Awaited<ReturnType<typeof createTestInquiries>> | null = null

// One test at a time: a country can be on the list once.
test.describe.configure({ mode: 'serial' })
test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/today')
})
test.afterEach(async ({ page }) => {
  await page.goto('about:blank')
  await inquiries?.remove()
  inquiries = null
  removeLocations(countryIds.splice(0))
  await Promise.all(guides.splice(0).map(g => g.remove()))
})

const field = (page: Page, key: string) => page.locator(`[data-field="${key}"]`)
const idIn = (page: Page) => new URL(page.url()).pathname.split('/').at(-1) ?? ''

/** Adds a country that is not on the list, from the screen; its card is open afterwards. */
async function addCountry(page: Page): Promise<{ id: string; name: string }> {
  const taken = (await listLocations()).map(c => c.name)
  const name = COUNTRIES.find(c => !taken.includes(c))!
  await page.goto('/guides')
  await page.getByRole('link', { name: 'Locations', exact: true }).click()
  await page.getByRole('button', { name: 'New location' }).click()
  const form = page.getByRole('form', { name: 'New location' })
  await form.getByLabel('Type').selectOption({ label: 'Country' })
  await form.getByRole('combobox', { name: 'Country' }).last().selectOption(name)
  await form.getByRole('button', { name: 'Save' }).click()
  await page.waitForURL(/\/guides\/locations\/[0-9a-f-]{36}$/)
  countryIds.push(idIn(page))
  return { id: idIn(page), name }
}
async function addPlace(page: Page, country: string, name: string): Promise<string> {
  await page.goto('/guides/locations')
  await page.getByRole('button', { name: 'New location' }).click()
  const form = page.getByRole('form', { name: 'New location' })
  await form.getByLabel('Type').selectOption({ label: `Place in ${country}` })
  await form.getByLabel('Name').fill(name)
  await form.getByRole('button', { name: 'Save' }).click()
  await page.waitForURL(/\/guides\/locations\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${name} · ${country}`)
  return idIn(page)
}
async function type(page: Page, key: string, text: string) {
  await field(page, key).getByRole('button', { name: 'Add', exact: true }).click()
  await field(page, key).getByRole('textbox').fill(text)
  await field(page, key).getByRole('button', { name: 'Save', exact: true }).click()
  await expect(field(page, key)).toContainText('✓ confirmed (Stefan Seed (staff), ')
}

test('a country and a place, values typed and confirmed, guides set; seen on the guide card and in Ask guide', async ({ page }, info) => {
  const stamp = `${info.workerIndex}-${Date.now()}`
  for (const name of ['Josh', 'Andy']) guides.push(await createTestGuide(`${name} E2E ${stamp}`))
  const [josh, andy] = guides
  await josh.confirmPrice(await josh.proposePrice({
    name: 'Full day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: 110_000 }],
  }), TEST_STAFF)

  const country = await addCountry(page)
  await expect(page.getByText('No data yet.')).toBeVisible()
  await type(page, 'licence_buyer', 'The client')

  const placeId = await addPlace(page, country.name, 'E2E lake')
  // From the country, in grey, until the place has its own.
  await expect(field(page, 'licence_buyer').locator('[data-inherited]')).toContainText(`from ${country.name}`)
  await proposeLocationField({ locationId: placeId, key: 'pitfalls', value: 'Wind after noon', source: { ref: 'e2e', quote: 'E2E lake: wind after noon' } })
  await page.reload()
  await expect(field(page, 'pitfalls')).toContainText('«E2E lake: wind after noon»')
  await field(page, 'pitfalls').getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(field(page, 'pitfalls')).toContainText('✓ confirmed (Stefan Seed (staff), ')

  const picker = page.locator('[data-location-guides]')
  await picker.getByRole('button', { name: 'Change' }).click()
  await picker.getByLabel('Add a guide').selectOption({ label: andy.name })
  await picker.getByLabel('Add a guide').selectOption({ label: josh.name })
  await picker.getByRole('button', { name: `Move ${josh.name} up` }).click()
  await picker.getByRole('button', { name: 'Save' }).click()
  await expect(picker).toContainText(`1. ${josh.name}`)
  await expect(picker).toContainText(`2. ${andy.name} (backup)`)
  await expect(page.locator('[data-price="Day trip"]')).toContainText('Full day · 2 anglers: NZ$1,320')

  await page.goto('/guides/locations')
  const row = page.locator(`[data-location="${placeId}"]`)
  await expect(row).toContainText(`first: ${josh.name}`)
  await expect(row).toContainText('1/16 ✓')

  await page.goto(`/guides/${andy.id}`)
  await expect(page.locator('[data-guide-locations]')).toContainText(`E2E lake · ${country.name} · backup`)

  inquiries = await createTestInquiries([{ row: { trip_country: country.name }, ai: { trip_location: `${country.name}, E2E lake` } }])
  await page.goto(`/inquiries/${inquiries.ids[0]}?tab=offer`)
  const ask = page.getByRole('region', { name: 'Ask guide' })
  await ask.getByRole('button', { name: 'Ask guide' }).click()
  await ask.getByRole('combobox', { name: 'Guide' }).click()
  const offered = await ask.getByRole('option').allTextContents()
  expect(offered.slice(0, 2)).toEqual([`${josh.name} — E2E lake, first choice`, `${andy.name} — E2E lake, backup`])
})

test('a run that finds nothing says so; a failed save keeps the text; hiding a country names its places', async ({ page }) => {
  const country = await addCountry(page)
  const placeId = await addPlace(page, country.name, 'E2E bay')

  await page.getByRole('button', { name: 'Extract from conversations' }).click()
  await expect(page.getByRole('status')).toContainText('Nothing found')
  await expect(page.getByText(/^Last run \d\d\.\d\d$/)).toBeVisible()

  await field(page, 'waters').getByRole('button', { name: 'Add', exact: true }).click()
  await field(page, 'waters').getByRole('textbox').fill('One long bay')
  await page.route('**/guides/locations/**', route => (route.request().method() === 'POST' ? route.abort() : route.continue()))
  await field(page, 'waters').getByRole('button', { name: 'Save', exact: true }).click()
  await expect(field(page, 'waters').getByRole('alert')).toHaveText('Not saved. Please try again.')
  await expect(field(page, 'waters').getByRole('textbox')).toHaveValue('One long bay')
  await page.unroute('**/guides/locations/**')
  await field(page, 'waters').getByRole('button', { name: 'Save', exact: true }).click()
  await expect(field(page, 'waters')).toContainText('✓ confirmed')

  await page.goto(`/guides/locations/${country.id}`)
  await page.getByRole('button', { name: 'Hide' }).click()
  const question = page.getByRole('group', { name: `Hide ${country.name}` })
  await expect(question).toContainText('E2E bay')
  await question.getByRole('button', { name: 'Hide' }).click()
  await page.waitForURL('**/guides/locations')
  await expect(page.locator(`[data-location="${placeId}"]`)).toHaveCount(0)
  expect((await page.goto(`/guides/locations/${placeId}`))?.status()).toBe(404)
})
