/**
 * The Pages section as Krzychu uses it (FA-A.30): a real browser signed in as staff, both apps, the
 * local database. The public site is a production build, so its page cache is the real one.
 */
import { expect, test, type Browser, type Page } from '@playwright/test'
import { createServiceClient } from '@fa/db/server'
import { createTestOfferPage, type TestOfferPage } from '@fa/db/testing/offer-page'

const STAFF_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const SITE = process.env.E2E_SITE_URL ?? ''

async function signIn(page: Page, who: 'staff' | 'angler') {
  await page.goto('/login')
  await page.getByLabel('Email address').fill(`${who}@seed.test`)
  await page.getByLabel('Password').fill(`seed-${who}-password-2026`)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

const made: TestOfferPage[] = []
async function offerPage(title: string, options: Omit<Parameters<typeof createTestOfferPage>[0], 'title'> = {}) {
  const offer = await createTestOfferPage({ title: `E2E ${title} ${Date.now()}`, ...options })
  made.push(offer)
  return offer
}
test.beforeEach(async ({ page }) => {
  await signIn(page, 'staff')
  await page.waitForURL('**/inquiries')
})
test.afterEach(async () => { for (const offer of made.splice(0)) await offer.remove() })

/** What a visitor gets: no session, no browser cache. */
const siteHtml = async (path: string) => {
  const answer = await fetch(`${SITE}${path}`, { cache: 'no-store' })
  return { status: answer.status, html: await answer.text() }
}
async function visitor<T>(browser: Browser, open: (page: Page) => Promise<T>): Promise<T> {
  const context = await browser.newContext()
  try { return await open(await context.newPage()) } finally { await context.close() }
}

test('a Patagonia offer page: set its location, see it move, edit its guides section, and the site has it at once', async ({ page }) => {
  const offer = await offerPage('Limay', { visible: true, location: `Old place ${Date.now()}` })
  const heading = `Your guides ${Date.now()}`
  expect((await siteHtml(offer.path)).status).toBe(200)

  // Control: the site's cache is real. A change nobody told the site about is not on it.
  const db = createServiceClient()
  const section = (await offer.sectionIds())[0]!
  await db.from('landing_sections').update({ heading: 'Nobody told the site' }).eq('id', section)
  expect((await siteHtml(offer.path)).html).not.toContain('Nobody told the site')

  await page.getByRole('link', { name: 'Pages' }).first().click()
  const patagonia = page.getByRole('region', { name: 'Patagonia', exact: true })
  const row = patagonia.locator(`[data-page="${offer.pageId}"]`)
  await expect(row).toContainText(offer.path)
  await expect(row).toContainText('New version on the site')
  await row.click()

  const place = `Río Negro ${Date.now()}`
  await page.getByLabel('Location', { exact: true }).selectOption('New location…')
  await page.getByLabel('New location').fill(place)
  await page.getByRole('button', { name: 'Save location' }).click()
  await expect(page.getByLabel('Location', { exact: true }).locator('option:checked')).toHaveText(place)
  await page.goto('/pages')
  await expect(patagonia.getByRole('group', { name: place }).locator(`[data-page="${offer.pageId}"]`)).toBeVisible()
  expect((await offer.audit()).at(-1)).toMatchObject({ changed_by: STAFF_ID, new_data: { location: place } })

  await row.click()
  await page.goto(`/pages/${offer.pageId}/sections/${section}`)
  await page.getByLabel('Heading (H2)').fill(heading)
  await page.getByRole('button', { name: 'Save section' }).click()
  await expect(page.getByText('Saved. The public page shows the change now.')).toBeVisible()
  expect((await siteHtml(offer.path)).html).toContain(heading)
})

test('a ready offer page goes live and back; an unready one is refused with the reason', async ({ page }) => {
  const ready = await offerPage('ready')
  await page.goto(`/pages/${ready.pageId}`)
  await expect(page.getByText('Old version on the site')).toBeVisible()
  const marker = `Only in the new version ${Date.now()}`
  await createServiceClient().from('landing_sections').update({ heading: marker }).eq('id', (await ready.sectionIds())[0]!)
  expect((await siteHtml(ready.path)).html).not.toContain(marker)

  await page.getByRole('radio', { name: 'New page' }).click()
  await expect(page.getByTestId('cms-state')).toHaveText('The new page is live.')
  await expect(page.getByText('New version on the site')).toBeVisible()
  expect((await siteHtml(ready.path)).html).toContain(marker)

  await page.getByRole('radio', { name: 'Old page' }).click()
  await expect(page.getByTestId('cms-state')).toContainText('The old page is live')
  expect((await siteHtml(ready.path)).html).not.toContain(marker)

  const unready = await offerPage('unready', { ready: false })
  await page.goto(`/pages/${unready.pageId}`)
  await page.getByRole('radio', { name: 'New page' }).click()
  await expect(page.getByTestId('cms-error')).toContainText('The new page cannot go live yet.')
  await expect(page.getByTestId('cms-problems')).toContainText('no visible inquiry form')
  expect((await unready.row()).visible).toBe(false)
})

test('one click opens the preview of a page clients cannot see, with no session on the site', async ({ page, browser }) => {
  const offer = await offerPage('preview')
  const other = await offerPage('other')
  await page.goto(`/pages/${offer.pageId}`)
  const opened = page.waitForEvent('popup')
  await page.getByRole('link', { name: 'Preview' }).click()
  const preview = await opened
  await preview.waitForURL(`${SITE}${offer.path}/preview?link=*`)
  await expect(preview.getByText('Admin preview')).toBeVisible()
  const link = preview.url()

  await visitor(browser, async (stranger) => {
    const open = async (url: string) => (await stranger.goto(url))!
    const good = await open(link)
    expect([good.status(), good.headers()['cache-control']]).toEqual([200, expect.stringContaining('no-store')])
    expect(await good.text()).toContain('noindex')
    const bad = {
      'no signature': `${SITE}${offer.path}/preview`,
      'a changed signature': `${link.slice(0, -4)}AAAA`,
      'issued for another page': link.replace(offer.path, other.path),
    }
    for (const [name, url] of Object.entries(bad)) expect((await open(url)).status(), name).toBe(404)
    // The preview left nothing behind: the public address still shows the old version.
    expect((await siteHtml(offer.path)).html).not.toContain('Admin preview')
  })
})

test('a country’s settings saved by staff are stored, audited and on the site at once', async ({ page }) => {
  const db = createServiceClient()
  const settings = async () => (await db.from('destination_hubs').select('h1, peak_months').eq('slug', 'sweden').single()).data!
  const before = await settings()
  const name = `Sweden ${Date.now()}`
  // Sweden has no best months in the seed, so its page has no such line yet.
  expect((await siteHtml('/sweden')).html).not.toContain('Best months')
  try {
    await page.goto('/pages')
    await page.getByRole('region', { name: 'Sweden' }).getByRole('link', { name: 'Country settings' }).click()
    await page.waitForURL('**/pages/countries/sweden')
    await page.getByLabel('Name in breadcrumbs and links').fill(name)
    await page.getByTestId('peak-months').getByRole('button', { name: 'Best months: Jul' }).click()
    await page.getByRole('button', { name: /Save/ }).click()
    await expect(page.getByText(/^Saved\./)).toBeVisible()
    expect((await siteHtml('/sweden')).html).toContain('Best months')
    expect(await settings()).toEqual({ h1: name, peak_months: [7] })
    const { data: audit } = await db.from('audit_log').select('changed_by, new_data').eq('table_name', 'destination_hubs').order('changed_at', { ascending: false }).limit(1).single()
    expect(audit?.changed_by).toBe(STAFF_ID)
    expect(JSON.stringify(audit?.new_data)).toContain(name)
  } finally {
    await db.from('destination_hubs').update(before).eq('slug', 'sweden')
  }
})

test('the tree’s counts per country are the database’s', async ({ page }) => {
  const db = createServiceClient()
  const counts = async () => {
    const { data } = await db.from('landing_pages').select('hub_slug')
    const counted: Record<string, number> = { patagonia: 0, iceland: 0, norway: 0, sweden: 0, finland: 0, 'new-zealand': 0 }
    for (const { hub_slug } of data!) counted[hub_slug] = (counted[hub_slug] ?? 0) + 1
    return counted
  }
  // The other tests add and remove pages meanwhile: compare only when nothing moved around the read.
  await expect(async () => {
    const before = await counts()
    await page.goto('/pages')
    const tree = Object.fromEntries(await page.locator('[data-country]').evaluateAll(all =>
      all.map(c => [c.getAttribute('data-country')!, c.querySelectorAll('[data-page]').length])))
    expect(await counts()).toEqual(before)
    expect(tree).toEqual(before)
  }).toPass({ timeout: 40_000 })
})

test('RED: an angler sees no Pages here, and staff still has no old panel', async ({ browser }) => {
  const offer = await offerPage('no access')
  await visitor(browser, async (angler) => {
    await signIn(angler, 'angler')
    await expect(angler.getByRole('heading', { name: 'No access' })).toBeVisible()
    for (const path of ['/pages', `/pages/${offer.pageId}`, '/pages/shared', '/pages/countries/iceland']) {
      await angler.goto(path)
      await expect(angler.getByRole('heading', { name: 'No access' })).toBeVisible()
      await expect(angler.getByText(offer.slug)).toHaveCount(0)
    }
  })
  await visitor(browser, async (staff) => {
    await staff.goto(`${SITE}/login`)
    await staff.locator('input[type="email"]').fill('staff@seed.test')
    await staff.locator('input[type="password"]').fill('seed-staff-password-2026')
    await staff.locator('button[type="submit"]').click()
    await staff.waitForURL(url => !url.pathname.startsWith('/login'))
    await staff.goto(`${SITE}/admin/pages`)
    expect(new URL(staff.url()).pathname).not.toContain('/admin')
  })
})
