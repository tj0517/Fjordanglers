/** The Guides screen as Krzychu uses it (FA-A.11): a real browser, the real app, the local database. */
import { expect, test, type Locator, type Page } from '@playwright/test'
import { auditOf, breakSavesOf, createTestGuide, type TestGuide } from '@fa/db/testing/guide-facts'
import { rejectGuideField } from '@fa/db/guides/fields'
import { formatCents } from '@fa/db/shared/format-price'
import { splitGuidePrice } from '@fa/db/shared/guides/price'

const STAFF_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const FULL_DAY = { name: 'Full day', areaId: null, currency: 'NZD', validFrom: null, validTo: null }
const OLD = { ...FULL_DAY, prices: [{ anglers: 2, priceCents: 110_000 }] }
const NEW = { ...FULL_DAY, prices: [{ anglers: 2, priceCents: 120_000 }] }

let guide: TestGuide

test.beforeEach(async ({ page }, info) => {
  guide = await createTestGuide(`E2E ${info.title.slice(0, 30)} ${info.workerIndex}-${Date.now()}`)
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/inquiries')
})
test.afterEach(async () => { await guide.remove() })

const openCard = (page: Page, tab = 'details') => page.goto(`/guides/${guide.id}?tab=${tab}`)
const field = (page: Page, key: string) => page.locator(`[data-field="${key}"]`)
const button = (within: Locator, name: string) => within.getByRole('button', { name, exact: true })
const confirmedPrices = async () => (await guide.prices()).filter(p => p.state === 'confirmed')

test('confirming a proposal: confirmed, audited, one less to confirm', async ({ page }) => {
  const id = await guide.propose('base', 'Taupō', 'I live in Taupō')
  await guide.propose('country', 'New Zealand')
  await page.goto('/guides')
  const row = page.locator(`[data-guide="${guide.id}"]`)
  await expect(row).toContainText('NZ · Taupō (unconfirmed)')
  await expect(row).toContainText('0/42 ✓')
  await expect(row).toContainText('2 to confirm')

  await row.click()
  const base = field(page, 'base')
  await expect(base).toContainText('I live in Taupō')
  await button(base, 'Confirm').click()
  await expect(base).toContainText('✓ confirmed (Stefan Seed (staff), ')

  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Guides' }).click()
  await expect(row).toContainText('1 to confirm')
  await expect(row).toContainText('1/42 ✓')
  await expect(row).toContainText('(country unconfirmed)')

  expect((await guide.fields()).base.confirmed).toMatchObject({ id, decidedBy: STAFF_ID })
  expect((await auditOf(id)).at(-1)).toMatchObject({ changed_by: STAFF_ID, new_data: { state: 'confirmed' } })
})

test('a price entry for 2 and 3 anglers is saved, and the preview is splitGuidePrice', async ({ page }) => {
  await openCard(page)
  await expect(page.getByText('No data yet. Waiting for the conversation import.')).toBeVisible()
  await openCard(page, 'prices')
  const list = page.getByRole('region', { name: 'Price list' })
  await button(list, 'Add entry').click()
  const entry = list.locator('[data-price-entry]')
  await entry.getByLabel('Name').fill('Full day')
  await entry.getByLabel('Currency').fill('nzd')
  const rows = entry.locator('[data-price-row]')
  await rows.nth(0).getByLabel('Anglers').fill('2')
  await rows.nth(0).getByLabel('Price for the group').fill('1 100')
  await button(entry, 'Add number of anglers').click()
  await rows.nth(1).getByLabel('Anglers').fill('3')
  await rows.nth(1).getByLabel('Price for the group').fill('1200.50')

  const previews = [110_000, 120_050].map((cents) => {
    const { clientCents, guideCents, depositCents } = splitGuidePrice(cents)
    const [client, toGuide, deposit] = [clientCents, guideCents, depositCents].map(c => formatCents(c, 'NZD'))
    return `client price ${client} · to the guide ${toGuide} · FA deposit ${deposit}`
  })
  await expect(entry.locator('[data-preview]')).toHaveText(previews)
  await button(entry, 'Save').click()
  await expect(entry).toContainText('✓ confirmed')
  await expect(entry.locator('[data-preview]')).toHaveText(previews)
  expect(await confirmedPrices()).toMatchObject([{
    name: 'Full day', currency: 'NZD', decidedBy: STAFF_ID,
    prices: [{ anglers: 2, priceCents: 110_000 }, { anglers: 3, priceCents: 120_050 }],
  }])
})

test.describe('confirming a clashing price', () => {
  test.beforeEach(async ({ page }) => {
    await guide.confirmPrice(await guide.proposePrice(OLD), STAFF_ID)
    await guide.proposePrice(NEW)
    await openCard(page, 'prices')
    await button(page.getByRole('region', { name: 'Price list' }), 'Confirm').click()
    const question = page.getByRole('group', { name: 'Two prices for the same thing' })
    await expect(question).toContainText('NZ$1,100')
    await expect(question).toContainText('NZ$1,200')
  })

  test('replace leaves one confirmed entry', async ({ page }) => {
    await page.getByRole('button', { name: 'Replace the old one' }).click()
    await expect(page.locator('[data-price-entry]')).toHaveCount(1)
    await expect(page.locator('[data-price-entry]')).toContainText('NZ$1,200')
    expect(await confirmedPrices()).toMatchObject([{ prices: NEW.prices }])
  })

  test('keep both leaves two with dates that do not overlap; overlapping dates are refused', async ({ page }) => {
    const question = page.getByRole('group', { name: 'Two prices for the same thing' })
    await page.getByRole('button', { name: 'Keep both with different dates' }).click()
    await question.getByLabel('Valid from').nth(0).fill('2027-01-01')
    await question.getByLabel('Valid to').nth(1).fill('2027-01-01')
    await page.getByRole('button', { name: 'Save with these dates' }).click()
    await expect(page.getByRole('region', { name: 'Price list' }).getByRole('alert')).toContainText('already a confirmed price')
    await expect(question.getByLabel('Valid from').nth(0)).toHaveValue('2027-01-01')
    expect(await confirmedPrices()).toHaveLength(1)

    await question.getByLabel('Valid to').nth(1).fill('2026-12-31')
    await page.getByRole('button', { name: 'Save with these dates' }).click()
    await expect(question).toHaveCount(0)
    await expect(page.locator('[data-price-entry]').filter({ hasText: '✓ confirmed' })).toHaveCount(2)
    expect((await confirmedPrices()).map(p => [p.validFrom, p.validTo, p.prices[0].priceCents]).sort()).toEqual([
      [null, '2026-12-31', 110_000], ['2027-01-01', null, 120_000],
    ].sort())
  })
})

test('a price typed in by hand that clashes gets the same question', async ({ page }) => {
  await guide.confirmPrice(await guide.proposePrice(OLD), STAFF_ID)
  await openCard(page, 'prices')
  await page.getByRole('button', { name: 'Add entry' }).click()
  const entry = page.locator('[data-price-entry]').filter({ has: page.getByLabel('Name') })
  await entry.getByLabel('Name').fill('full DAY')
  await entry.getByLabel('Currency').fill('NZD')
  await entry.getByLabel('Anglers').fill('2')
  await entry.getByLabel('Price for the group').fill('1200')
  await button(entry, 'Save').click()
  await page.getByRole('button', { name: 'Replace the old one' }).click()
  await expect(page.locator('[data-price-entry]')).toHaveCount(1)
  expect(await confirmedPrices()).toMatchObject([{ name: 'full DAY', sourceKind: 'person' }])
})

test('a failed save shows a message next to the field and keeps what was typed', async ({ page }) => {
  await openCard(page)
  const region = field(page, 'region')
  await button(region, 'Add').click()
  await region.getByLabel('Region').fill('Waikato, typed by hand')

  const repair = breakSavesOf(guide.id)
  try {
    await button(region, 'Save').click()
    await expect(region.getByRole('alert')).toHaveText('Not saved. Please try again.')
    await expect(region.getByLabel('Region')).toHaveValue('Waikato, typed by hand')
  } finally {
    repair()
  }
  // The same when the server cannot be reached at all.
  await page.route('**/guides/**', route => (route.request().method() === 'POST' ? route.abort() : route.continue()))
  await button(region, 'Save').click()
  await expect(button(region, 'Save')).toBeEnabled()
  await expect(region.getByRole('alert')).toHaveText('Not saved. Please try again.')
  await expect(region.getByLabel('Region')).toHaveValue('Waikato, typed by hand')
  await page.unroute('**/guides/**')

  await button(region, 'Save').click()
  await expect(region).toContainText('✓ confirmed')
  await expect(region.getByRole('alert')).toHaveCount(0)
})

test('somebody else decided first: the message, the current state, and the typed text', async ({ page }) => {
  const id = await guide.propose('base', 'Taupo')
  await openCard(page)
  const base = field(page, 'base')
  await button(base, 'Correct').click()
  await base.getByLabel('Base').fill('Taupō')
  await rejectGuideField(id, STAFF_ID)
  await button(base, 'Save').click()
  await expect(base.getByRole('alert')).toContainText('Someone else decided about this first')
  await expect(base.locator('[data-proposal]')).toHaveCount(0)
  await expect(base.getByLabel('Base')).toHaveValue('Taupō')
  await button(base, 'Save').click()
  await expect(base).toContainText('✓ confirmed')
})

test('correct, withdraw and choose between differing proposals', async ({ page }) => {
  await guide.propose('season_opens', '11-01', 'we start early Nov')
  await guide.propose('season_opens', '10-15', 'mid October this time')
  await openCard(page)
  const opens = field(page, 'season_opens')
  await expect(opens.locator('[data-proposal]')).toContainText(['1 November', '15 October'])
  await button(opens.locator('[data-proposal]').nth(1), 'Confirm').click()
  await expect(opens).toContainText('✓ confirmed')
  await button(opens.locator('[data-proposal]'), 'Reject').click()
  await expect(opens.locator('[data-proposal]')).toHaveCount(0)

  await button(opens, 'Correct').click()
  await opens.getByLabel('Opens: day').selectOption('20')
  await button(opens, 'Save').click()
  await expect(opens).toContainText('20 October')
  await button(opens, 'Withdraw').click()
  await expect(button(opens, 'Add')).toBeVisible()
  expect((await guide.fields()).season_opens).toMatchObject({ confirmed: null, proposed: [] })
})

test('the list: most waiting first, search and filters, also after coming back from a card', async ({ page }) => {
  for (const key of ['region', 'company', 'waters', 'species', 'day_plan', 'difficulty', 'season_best', 'pickup_time'] as const) await guide.propose(key, 'x')
  await guide.propose('country', 'Chile')
  await page.goto('/guides')
  await expect(page.locator('[data-guide]').first()).toHaveAttribute('data-guide', guide.id)
  await page.getByLabel('Country').selectOption('Chile')
  await expect(page.locator(`[data-guide="${guide.id}"]`)).toBeVisible()
  await page.getByLabel('Search by name').fill(guide.name)
  await page.locator(`[data-guide="${guide.id}"]`).click()
  await page.waitForURL(`**/guides/${guide.id}`)
  await page.goBack()
  await expect(page.getByLabel('Search by name')).toHaveValue(guide.name)
  await expect(page.locator('[data-guide]')).toHaveCount(1)
  await page.getByLabel('Status').selectOption('active')
  await expect(page.getByText('No guides match.')).toBeVisible()
})
