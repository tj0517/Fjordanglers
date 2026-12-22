/** Areas on the guide's card as Krzychu uses them (FA-A.12): a real browser and database, no tile server. */
import { expect, test, type Locator, type Page } from '@playwright/test'
import { readGuideAreas, renameGuideArea } from '@fa/db/guides/areas'
import { addPriceEntry, type PriceEntryContent } from '@fa/db/guides/price-list'
import { breakSavesOf, createTestGuide, type TestGuide } from '@fa/db/testing/guide-facts'

const STAFF_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const FULL_DAY: PriceEntryContent = {
  name: 'Full day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: 110_000 }],
}
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64')

let guide: TestGuide

test.beforeEach(async ({ page }, info) => {
  guide = await createTestGuide(`E2E area ${info.title.slice(0, 24)} ${info.workerIndex}-${Date.now()}`)
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ contentType: 'image/png', body: TILE }))
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  // No mouse yet: on a phone there is none, and where it last was would take the hover back after a tap.
  await page.getByLabel('Password').press('Enter')
  await page.waitForURL('**/inquiries')
})
test.afterEach(async () => { await guide.remove() })

const button = (within: Page | Locator, name: string) => within.getByRole('button', { name, exact: true })
const section = (page: Page) => page.getByRole('region', { name: 'Areas' })
const map = (page: Page) => section(page).locator('.leaflet-container')
const prices = (page: Page) => page.getByRole('region', { name: 'Price list' })
/** The price list and the map are two tabs of the card. */
const openTab = async (page: Page, name: 'Prices' | 'Areas') => {
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name }).click()
  await expect(page.getByRole('region', { name: name === 'Areas' ? 'Areas' : 'Price list' })).toBeVisible()
}
const outlines = (page: Page) => map(page).locator('path.leaflet-interactive, .leaflet-overlay-pane path')
const names = (page: Page) => map(page).locator('.leaflet-tooltip')
/** The one name on the map; Leaflet fades the one before it out for 200 ms. */
async function expectName(page: Page, name: string) {
  await expect(names(page)).toHaveCount(1)
  await expect(names(page)).toHaveText(name)
}
const areas = () => readGuideAreas(guide.id)
const current = async () => (await guide.prices()).filter(p => p.state === 'confirmed')
const pin = (areaId: string | null, priceCents = 110_000, name = 'Full day') =>
  addPriceEntry({ guideId: guide.id, actorId: STAFF_ID, entry: { ...FULL_DAY, areaId, name, prices: [{ anglers: 2, priceCents }] } })

/** Without areas the map opens on the guide's country, also while it is only proposed. */
async function openCard(page: Page) {
  if ((await guide.fields()).country.proposed.length === 0) await guide.propose('country', 'New Zealand')
  await page.goto(`/guides/${guide.id}?tab=areas`)
  await expect(map(page)).toBeVisible()
  await map(page).scrollIntoViewIfNeeded()
}

/**
 * The map in the middle of the screen before a hover: the card goes on below the price list (App,
 * Files, Photos), so a reload or a form closing above the map can leave it partly off the screen.
 */
const showMap = (page: Page) => map(page).evaluate(el => el.scrollIntoView({ block: 'center' }))

/** The middle of a drawn path, on the screen. */
async function middle(path: Locator) {
  const box = await path.boundingBox()
  if (box == null) throw new Error('no outline')
  return [box.x + box.width / 2, box.y + box.height / 2] as const
}

/** The first two corners of a shape, left open. */
async function startShape(page: Page, x: number, y: number) {
  const box = await map(page).boundingBox()
  if (box == null) throw new Error('no map')
  for (const dx of [0, 60]) {
    await page.mouse.move(box.x + x + dx, box.y + y, { steps: 3 })
    await page.mouse.down()
    await page.mouse.up()
    await page.waitForTimeout(120)
  }
}

/**
 * Clicks the corners of a square, then the first one again to close it. At a person's pace:
 * leaflet-draw takes no new point for 50 ms after a click.
 */
async function outline(page: Page, x: number, y: number, size = 70) {
  const box = await map(page).boundingBox()
  if (box == null) throw new Error('no map')
  for (const [dx, dy] of [[0, 0], [size, 0], [size, size], [0, size], [0, 0]]) {
    await page.mouse.move(box.x + x + dx, box.y + y + dy, { steps: 3 })
    await page.mouse.down()
    await page.mouse.up()
    await page.waitForTimeout(120)
  }
}

test('an area with two separate shapes, a name and a pinned price are there after a reload', async ({ page }) => {
  await openCard(page)
  await button(section(page), 'Draw area').click()
  const form = section(page).getByRole('form', { name: 'New area' })
  await outline(page, 120, 120)
  await expect(form).toContainText('Shape 1')
  await button(form, 'Add another shape').click()
  await outline(page, 420, 160)
  await expect(form).toContainText('Shape 2')
  await form.getByLabel('Area name').fill('Two lakes')
  await button(form, 'Save').click()
  const row = section(page).locator('[data-area]')
  await expect(row).toContainText('Two lakes · 0 prices')

  await openTab(page, 'Prices')
  await button(prices(page), 'Add entry').click()
  const entry = prices(page).locator('[data-price-entry]')
  await entry.getByLabel('Name').fill('Full day')
  await expect(entry.getByLabel('Area').locator('option')).toHaveText(['All areas', 'Two lakes'])
  await entry.getByLabel('Area').selectOption('Two lakes')
  await entry.getByLabel('Currency').fill('NZD')
  await entry.getByLabel('Anglers').fill('2')
  await entry.getByLabel('Price for the group').fill('1100')
  await button(entry, 'Save').click()
  await expect(entry).toContainText('✓ confirmed')

  await openTab(page, 'Areas')
  await page.reload()
  await expect(row).toContainText('Two lakes · 1 price')
  await expect(outlines(page)).toHaveCount(2)
  await showMap(page)
  await expect(names(page)).toHaveCount(0)
  for (const shape of [0, 1]) {
    await page.mouse.move(...await middle(outlines(page).nth(shape)))
    await expectName(page, 'Two lakes')
    await page.mouse.move(0, 0)
    await expect(names(page)).toHaveCount(0)
  }
  await openTab(page, 'Prices')
  await expect(entry).toContainText('· Two lakes ·')
  const [area] = await areas()
  expect(area.shape.coordinates).toHaveLength(2)
  expect(await current()).toMatchObject([{ areaId: area.id, decidedBy: STAFF_ID }])
})

test('edit shape: move a point, add a shape, remove one; the price stays pinned', async ({ page }) => {
  const id = await guide.area('Lake Taupō', STAFF_ID)
  await pin(id)
  const [before] = await areas()
  await openCard(page)
  await button(section(page), 'Edit shape').click()
  const form = section(page).getByRole('form', { name: 'Edit shape' })
  const handle = map(page).locator('.leaflet-editing-icon').first()
  const at = await handle.boundingBox()
  if (at == null) throw new Error('no handle')
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
  await page.mouse.down()
  await page.mouse.move(at.x - 40, at.y + 20, { steps: 5 })
  await page.mouse.up()
  await button(form, 'Add another shape').click()
  await outline(page, 80, 20, 50)
  await expect(form).toContainText('Shape 2')
  await button(form, 'Save').click()
  await expect(form).toHaveCount(0)
  const [moved] = await areas()
  expect(moved).toMatchObject({ id, version: 2 })
  expect(moved.shape.coordinates).toHaveLength(2)
  expect(moved.shape.coordinates[0]).not.toEqual(before.shape.coordinates[0])

  await button(section(page), 'Edit shape').click()
  await button(form, 'Remove shape 1').click()
  await button(form, 'Remove shape 1').click()
  await button(form, 'Save').click()
  await expect(section(page).getByRole('alert')).toHaveText('Draw at least one shape.')
  await button(form, 'Cancel').click()
  await button(section(page), 'Edit shape').click()
  await button(form, 'Remove shape 1').click()
  await button(form, 'Save').click()
  await expect(form).toHaveCount(0)
  expect((await areas())[0].shape.coordinates).toEqual([moved.shape.coordinates[1]])
  expect(await current()).toMatchObject([{ areaId: id }])
})

test('a failed save keeps the drawing and the typed name; a name with markup is plain text', async ({ page }) => {
  const markup = '<img src=x onerror="document.title=\'hacked\'">'
  await guide.area('Lake Taupō', STAFF_ID)
  await openCard(page)
  await button(section(page), 'Draw area').click()
  const form = section(page).getByRole('form', { name: 'New area' })
  await outline(page, 80, 20, 50)
  await form.getByLabel('Area name').fill('lake TAUPŌ')
  await button(form, 'Save').click()
  await expect(section(page).getByRole('alert')).toHaveText('This guide already has an area with this name.')
  await expect(form.getByLabel('Area name')).toHaveValue('lake TAUPŌ')
  await expect(form).toContainText('Shape 1')

  await form.getByLabel('Area name').fill(markup)
  const repair = breakSavesOf(guide.id)
  try {
    await button(form, 'Save').click()
    await expect(section(page).getByRole('alert')).toHaveText('Not saved. Please try again.')
    await expect(form.getByLabel('Area name')).toHaveValue(markup)
    await expect(map(page).locator('.leaflet-editing-icon')).not.toHaveCount(0)
  } finally {
    repair()
  }
  await button(form, 'Save').click()
  await expect(form).toHaveCount(0)
  await expect(outlines(page)).toHaveCount(2)
  await showMap(page)
  const box = await map(page).boundingBox()
  if (box == null) throw new Error('no map')
  await page.mouse.move(box.x + 105, box.y + 45)
  await expectName(page, markup)
  await expect(names(page).locator('img')).toHaveCount(0)
  expect(await page.title()).not.toBe('hacked')
})

const UNFINISHED = 'Close the shape you started, or drop it.'

test('a new area with an unfinished shape is not saved until the shape is closed or dropped', async ({ page }) => {
  await openCard(page)
  await button(section(page), 'Draw area').click()
  const form = section(page).getByRole('form', { name: 'New area' })
  await outline(page, 120, 120)
  await form.getByLabel('Area name').fill('Two lakes')
  await button(form, 'Add another shape').click()
  await startShape(page, 420, 160)
  await button(form, 'Save').click()
  await expect.soft(section(page).getByRole('alert')).toHaveText(UNFINISHED)
  expect((await areas()).map(a => `${a.name}: ${a.shape.coordinates.length} shape`)).toEqual([])
  await expect(form).toContainText('Shape 1')
  await expect(form.getByLabel('Area name')).toHaveValue('Two lakes')

  await button(form, 'Drop unfinished shape').click()
  await expect(section(page).getByRole('alert')).toHaveCount(0)
  await expect(form).toContainText('Shape 1')
  await expect(form).not.toContainText('Shape 2')
  await button(form, 'Save').click()
  await expect(form).toHaveCount(0)
  expect(await areas()).toMatchObject([{ name: 'Two lakes', shape: { coordinates: { length: 1 } } }])
})

test('edit shape with an unfinished shape is not saved; closing it saves both', async ({ page }) => {
  await guide.area('Lake Taupō', STAFF_ID)
  const before = await areas()
  await openCard(page)
  await button(section(page), 'Edit shape').click()
  const form = section(page).getByRole('form', { name: 'Edit shape' })
  await button(form, 'Add another shape').click()
  await startShape(page, 80, 20)
  await button(form, 'Save').click()
  await expect.soft(section(page).getByRole('alert')).toHaveText(UNFINISHED)
  expect(await areas()).toEqual(before)

  const box = await map(page).boundingBox()
  if (box == null) throw new Error('no map')
  for (const [x, y] of [[140, 70], [80, 20]]) {
    await page.mouse.move(box.x + x, box.y + y, { steps: 3 })
    await page.mouse.down()
    await page.mouse.up()
    await page.waitForTimeout(120)
  }
  await expect(form).toContainText('Shape 2')
  await expect(section(page).getByRole('alert')).toHaveCount(0)
  // Nothing clicked yet: there is nothing to lose, so Save works.
  await button(form, 'Add another shape').click()
  await button(form, 'Save').click()
  await expect(form).toHaveCount(0)
  expect((await areas())[0].shape.coordinates).toHaveLength(2)
})

test('a new area can be outlined on top of an existing one, and both names can be read', async ({ page }) => {
  const id = await guide.area('Big lake', STAFF_ID)
  await openCard(page)
  const [x, y] = await middle(outlines(page))
  const box = await map(page).boundingBox()
  if (box == null) throw new Error('no map')
  await button(section(page), 'Draw area').click()
  const form = section(page).getByRole('form', { name: 'New area' })
  await outline(page, x - box.x, y - box.y, 40)
  await expect(form).toContainText('Shape 1')
  await expectName(page, 'Shape 1')
  await form.getByLabel('Area name').fill('Small bay')
  await button(form, 'Save').click()
  await expect(form).toHaveCount(0)
  expect((await areas()).map(a => [a.name, a.version])).toEqual([['Big lake', 1], ['Small bay', 1]])

  // Also after the big one was saved last, and would lie on top.
  await renameGuideArea({ guideId: guide.id, areaId: id, version: 1, name: 'Bigger lake', actorId: STAFF_ID })
  await openCard(page)
  await expect(outlines(page)).toHaveCount(2)
  const [cx, cy] = await middle(outlines(page).first())
  await page.mouse.move(cx + 20, cy + 20)
  await expectName(page, 'Small bay')
  await page.mouse.move(cx - 20, cy - 20)
  await expectName(page, 'Bigger lake')
})

test('somebody else changed the area first: the message, the current state and the drawing', async ({ page }) => {
  const id = await guide.area('Lake Taupō', STAFF_ID)
  await openCard(page)
  await button(section(page), 'Edit shape').click()
  const form = section(page).getByRole('form', { name: 'Edit shape' })
  await renameGuideArea({ guideId: guide.id, areaId: id, version: 1, name: 'Taupō', actorId: STAFF_ID })
  await button(form, 'Save').click()
  await expect(section(page).getByRole('alert')).toContainText('Someone else changed or deleted this area first')
  await expect(section(page).locator('[data-area]')).toContainText('Taupō · 0 prices')
  await expect(form).toContainText('Shape 1')
  await button(form, 'Save').click()
  await expect(form).toHaveCount(0)
  expect(await areas()).toMatchObject([{ name: 'Taupō', version: 3 }])
})

test.describe('deleting an area', () => {
  let id = ''
  test.beforeEach(async () => { id = await guide.area('Lake Taupō', STAFF_ID) })

  async function openDialog(page: Page) {
    await openCard(page)
    await button(section(page), 'Delete').click()
    return page.getByRole('dialog', { name: 'Delete Lake Taupō' })
  }

  test('without prices: after a confirmation', async ({ page }) => {
    const dialog = await openDialog(page)
    await button(dialog, 'Cancel').click()
    await expect(dialog).toHaveCount(0)
    await button(section(page), 'Delete').click()
    await button(dialog, 'Delete area').click()
    await expect(section(page).locator('[data-area]')).toHaveCount(0)
    expect(await areas()).toEqual([])
  })

  test('with prices, to all areas', async ({ page }) => {
    await pin(id)
    await guide.proposePrice({ ...FULL_DAY, areaId: id, name: 'Half day' })
    const dialog = await openDialog(page)
    await expect(dialog).toContainText('These 2 prices are pinned to it')
    await expect(dialog).toContainText('Full day')
    await expect(dialog).toContainText('Half day')
    await button(dialog, 'Move to all areas').click()
    await expect(dialog).toHaveCount(0)
    await openTab(page, 'Prices')
    await expect(prices(page).locator('[data-price-entry]')).toHaveCount(2)
    await expect(prices(page)).not.toContainText('Lake Taupō')
    expect(await areas()).toEqual([])
    expect((await guide.prices()).filter(p => p.areaId == null).map(p => [p.name, p.state]).sort())
      .toEqual([['Full day', 'confirmed'], ['Half day', 'proposed']])
  })

  test('with prices, to history', async ({ page }) => {
    await pin(id)
    const dialog = await openDialog(page)
    await button(dialog, 'Move to history').click()
    await expect(dialog).toHaveCount(0)
    await openTab(page, 'Prices')
    await expect(prices(page).locator('[data-price-entry]')).toHaveCount(0)
    expect(await areas()).toEqual([])
    expect(await guide.prices()).toMatchObject([{ state: 'superseded', areaId: id }])
  })

  test('a clash: both prices are shown and nothing changes until it is answered', async ({ page }) => {
    await pin(null, 100_000)
    await pin(id)
    const before = [await areas(), await guide.prices()]
    const dialog = await openDialog(page)
    await button(dialog, 'Move to all areas').click()
    const question = dialog.getByRole('group', { name: 'Two prices for the same thing' })
    await expect(question).toContainText('NZ$1,100')
    await expect(question).toContainText('NZ$1,000')
    await expect(button(dialog, 'Delete area')).toBeDisabled()
    expect([await areas(), await guide.prices()]).toEqual(before)

    await question.getByLabel('Keep both with different dates').check()
    await question.getByLabel('Valid from').nth(0).fill('2027-01-01')
    await question.getByLabel('Valid to').nth(1).fill('2027-01-01')
    await button(dialog, 'Delete area').click()
    await expect(dialog.getByRole('alert')).toContainText('already a confirmed price')
    expect([await areas(), await guide.prices()]).toEqual(before)

    await question.getByLabel('Valid to').nth(1).fill('2026-12-31')
    await button(dialog, 'Delete area').click()
    await expect(dialog).toHaveCount(0)
    expect(await areas()).toEqual([])
    expect((await current()).map(p => [p.areaId, p.prices[0].priceCents, p.validFrom, p.validTo]).sort((a, b) => Number(a[1]) - Number(b[1])))
      .toEqual([[null, 100_000, null, '2026-12-31'], [null, 110_000, '2027-01-01', null]])
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('the map and the list are there, a price can be pinned, the drawing buttons are not', async ({ page }) => {
    const id = await guide.area('Lake Taupō', STAFF_ID)
    const price = await pin(null)
    await openCard(page)
    await expect(outlines(page)).toHaveCount(1)
    await expect(names(page)).toHaveCount(0)
    await page.touchscreen.tap(...await middle(outlines(page)))
    await page.waitForTimeout(500)
    await expectName(page, 'Lake Taupō')
    await expect(outlines(page)).toHaveCSS('outline-style', 'none')
    const row = section(page).locator('[data-area]')
    await expect(row).toContainText('Lake Taupō · 0 prices')
    await expect(button(section(page), 'Draw area')).toHaveCount(0)
    await expect(button(section(page), 'Edit shape')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

    await openTab(page, 'Prices')
    const entry = prices(page).locator('[data-price-entry]')
    await button(entry, 'Correct').click()
    await entry.getByLabel('Area').selectOption('Lake Taupō')
    await button(entry, 'Save').click()
    await expect(entry).toContainText('· Lake Taupō ·')
    await openTab(page, 'Areas')
    await expect(row).toContainText('Lake Taupō · 1 price')
    expect(await current()).toMatchObject([{ areaId: id, correctsId: price }])

    await button(row, 'Rename').click()
    await row.getByLabel('New name').fill('Taupō')
    await button(row, 'Save').click()
    await expect(row).toContainText('Taupō · 1 price')
    await openTab(page, 'Prices')
    await expect(entry).toContainText('· Taupō ·')
  })
})
