/** The grouped menu (FA-A.44) in a real browser: on a computer, on a phone, folded to icons, and by keyboard. */
import { expect, test, type Locator, type Page } from '@playwright/test'
import { GROUPS, SECTIONS } from '../src/lib/sections'

async function signIn(page: Page, who: 'admin' | 'staff') {
  await page.goto('/login')
  await page.getByLabel('Email address').fill(`${who}@seed.test`)
  await page.getByLabel('Password').fill(`seed-${who}-password-2026`)
  await page.getByLabel('Password').press('Enter')
  await page.waitForURL('**/today')
}
const menu = (page: Page) => page.getByRole('navigation', { name: 'Sections' })
const group = (page: Page, name: string) => menu(page).getByRole('button', { name, exact: true })
const link = (page: Page, name: string) => menu(page).getByRole('link', { name: new RegExp(`^${name}( \\(\\d+\\))?$`) })
const names = async (page: Page) => (await menu(page).getByRole('link').allTextContents()).map(text => text.replace(/\d+$/, ''))
const isOpen = (at: Locator, open: boolean) => expect(at).toHaveAttribute('aria-expanded', String(open))
const TOP = ['Today', 'Inquiries', 'Opieka', 'Guides', 'Bot settings']
const MAIL = ['Today', 'Inquiries', 'Opieka', 'Guides', 'Emails', 'Newsletter', 'Bot settings']

test('on a computer: groups open and close, the group of the open screen opens, a reload keeps them', async ({ page }) => {
  await signIn(page, 'admin')
  await expect(link(page, 'Bot settings')).toBeVisible()
  expect(await names(page)).toEqual(TOP)

  await group(page, 'Mail').click()
  await isOpen(group(page, 'Mail'), true)
  expect(await names(page)).toEqual(MAIL)
  await page.reload()
  await isOpen(group(page, 'Mail'), true)
  // The server drew it so: the menu is right before any script runs.
  const answer = await (await page.request.get('/today')).text()
  expect(answer).toContain('href="/newsletter"')
  expect(answer).not.toContain('href="/finances"')

  await group(page, 'Mail').click()
  await isOpen(group(page, 'Mail'), false)
  await expect(link(page, 'Newsletter')).toHaveCount(0)

  // Opened by its screen, a group stays open afterwards, until it is clicked (tj, 2026-12-26).
  await page.goto('/ads')
  await isOpen(group(page, 'Money'), true)
  await expect(link(page, 'Ads')).toHaveAttribute('aria-current', 'page')
  await link(page, 'Guides').click()
  await page.waitForURL('**/guides')
  await isOpen(group(page, 'Money'), true)
  await page.reload()
  await isOpen(group(page, 'Money'), true)
  await group(page, 'Money').click()
  await page.reload()
  await isOpen(group(page, 'Money'), false)
})

test('folded to icons: a click on the icon of a group shows the icons of its screens below it', async ({ page }) => {
  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Collapse' }).click()
  const site = group(page, 'Site')
  await isOpen(site, false)
  await site.click()
  await isOpen(site, true)
  const [icon, first] = [(await site.boundingBox())!, (await link(page, 'Pages').boundingBox())!]
  expect(first.y).toBeGreaterThanOrEqual(icon.y + icon.height)
  expect(first.x + first.width).toBeLessThanOrEqual(56)

  await page.reload()
  await expect(page.getByRole('button', { name: 'Expand menu' })).toBeVisible()
  await isOpen(site, true)
  await link(page, 'Blog').click()
  await page.waitForURL('**/blog')
  await expect(link(page, 'Blog')).toHaveAttribute('aria-current', 'page')
  await site.click()
  await expect(link(page, 'Blog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Expand menu' }).click()
  await expect(group(page, 'Site')).toHaveText('Site')
})

test('on a phone: the same groups in the menu that slides out, big enough for a finger', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, 'admin')
  const slideOut = page.getByRole('button', { name: 'Open navigation' })
  await slideOut.click()
  await isOpen(group(page, 'Money'), false)
  await group(page, 'Money').click()
  for (const at of [group(page, 'Money'), link(page, 'Finances')]) expect((await at.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await link(page, 'Finances').click()
  await page.waitForURL('**/finances')
  await expect(menu(page)).toHaveCount(0)
  await page.reload()
  await slideOut.click()
  await isOpen(group(page, 'Money'), true)
  await group(page, 'Money').click()
  await expect(link(page, 'Finances')).toHaveCount(0)
})

test('the keyboard alone opens every screen', async ({ page }) => {
  test.setTimeout(180_000)
  await signIn(page, 'admin')
  const focused = () => page.evaluate(() => document.activeElement?.closest('nav[aria-label=Sections]') == null ? '' : document.activeElement?.textContent?.replace(/\d+$/, '') ?? '')
  const tabTo = async (name: string) => {
    for (let i = 0; i < 40 && await focused() !== name; i++) await page.keyboard.press('Tab')
    expect(await focused()).toBe(name)
  }
  for (const { href, label, group: of } of SECTIONS) {
    await page.goto(href === '/today' ? '/inquiries' : '/today')
    await expect(link(page, 'Today')).toBeVisible()
    await page.waitForLoadState('networkidle')
    if (of != null && await group(page, GROUPS[of]).getAttribute('aria-expanded') === 'false') {
      await tabTo(GROUPS[of])
      await page.keyboard.press('Enter')
      await isOpen(group(page, GROUPS[of]), true)
    }
    await tabTo(label)
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`${href}($|[/?])`))
    await expect(link(page, label)).toHaveAttribute('aria-current', 'page')
  }
})

test('staff: Money holds Destinations and Quality only', async ({ page }) => {
  await signIn(page, 'staff')
  for (const name of Object.values(GROUPS)) await group(page, name).click()
  await expect(link(page, 'Quality')).toBeVisible()
  expect(await names(page)).toEqual(['Today', 'Inquiries', 'Opieka', 'Guides', 'Pages', '2027 page', 'Blog', 'Reviews', 'Emails', 'Newsletter', 'Destinations', 'Quality', 'Bot settings'])
})
