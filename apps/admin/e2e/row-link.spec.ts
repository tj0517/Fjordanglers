/**
 * A click anywhere in a row opens that row's inquiry (FA-A.17). On production every row opened the same
 * card: Safari may ignore `position: relative` on a `<tr>`, and links stretched over their rows then all
 * cover the whole table. The second run of each case makes any browser behave like that.
 */
import { expect, test, type Page } from '@playwright/test'
import { createTestInquiries } from '@fa/db/testing/inquiries'

let inquiries: Awaited<ReturnType<typeof createTestInquiries>>
let tag = ''

test.beforeEach(async ({ page }, info) => {
  tag = `Row ${info.workerIndex}-${Date.now()}`
  const paid = { status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z' }
  inquiries = await createTestInquiries([{ status: 'qualifying' }, paid].flatMap(phase =>
    ['First', 'Second', 'Third'].map(name => ({ row: { ...phase, angler_name: `${tag} ${name}` } }))))
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/inquiries')
})
test.afterEach(async () => { await inquiries.remove() })

const LISTS = [
  { list: 'Inquiries', path: () => `/inquiries?tab=active&q=${encodeURIComponent(tag)}`, row: 'data-inquiry', ours: () => inquiries.ids.slice(0, 3) },
  { list: 'Opieka', path: () => '/care?tab=trips', row: 'data-trip', ours: () => inquiries.ids.slice(3) },
]

/** Clicks the row's right end, far from the name, and says whose card opened. */
async function openedFrom(page: Page, row: string, id: string): Promise<string> {
  const target = page.locator(`[${row}="${id}"]`)
  await target.evaluate(row => row.scrollIntoView({ block: 'center' }))
  const box = (await target.boundingBox())!
  // A page just loaded may not listen yet: click again until some card opens. A wrong one ends it too.
  const moved = await expect(async () => {
    await page.mouse.click(box.x + box.width - 12, box.y + box.height - 8)
    await page.waitForURL(/\/inquiries\/[0-9a-f-]{36}/, { timeout: 3_000 })
  }).toPass({ timeout: 10_000 }).then(() => true, () => false)
  if (!moved) return 'no card'
  return new URL(page.url()).pathname.split('/').at(-1)!
}

for (const { list, path, row, ours } of LISTS) {
  for (const [screen, width] of [['a wide screen', 1440], ['a phone', 390]] as const) {
    for (const css of ['', 'tr { position: static !important }']) {
      test(`${list}, ${screen}${css === '' ? '' : ', a browser that cannot position a row'}: each row opens its own card`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.goto(path())
        for (const id of ours()) await expect(page.locator(`[${row}="${id}"]`)).toBeVisible()
        // In the order on the screen: the first, a middle and the last of ours.
        const ids = (await page.locator(`[${row}]`).evaluateAll((rows, name) => rows.map(r => r.getAttribute(name)!), row))
          .filter(id => ours().includes(id))
        const opened: string[] = []
        for (const id of ids) {
          await page.goto(path())
          await expect(page.locator(`[${row}="${id}"]`)).toBeVisible()
          if (css !== '') await page.addStyleTag({ content: css })
          opened.push(await openedFrom(page, row, id))
        }
        expect(opened).toEqual(ids)
      })
    }
  }
}

test('the name stays a real link: keyboard, a new tab, and the way back keeps the search', async ({ page }) => {
  await page.goto(LISTS[0].path())
  const row = page.locator(`[data-inquiry="${inquiries.ids[1]}"]`)
  const [fromLink] = await Promise.all([page.context().waitForEvent('page'), row.getByRole('link').click({ modifiers: ['ControlOrMeta'] })])
  await expect(fromLink).toHaveURL(new RegExp(inquiries.ids[1]))
  const [fromRow] = await Promise.all([page.context().waitForEvent('page'), row.getByRole('cell').last().click({ modifiers: ['ControlOrMeta'] })])
  await expect(fromRow).toHaveURL(new RegExp(inquiries.ids[1]))
  await expect(page).toHaveURL(/tab=active/)

  await row.getByRole('link').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: `${tag} Second` })).toBeVisible()
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Inquiries' }).click()
  await expect(page.getByLabel('Search by name or e-mail')).toHaveValue(tag, { timeout: 30_000 })
})
