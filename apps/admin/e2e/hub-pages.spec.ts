/**
 * Pages under a country, made in the panel (FA-A.31): a real browser signed in as staff, both apps, the
 * local database. The public site is a production build, so its page cache and its proxy are the real ones.
 */
import { expect, test, type Page } from '@playwright/test'
import { createServiceClient } from '@fa/db/server'
import { createTestOfferPage, type TestOfferPage } from '@fa/db/testing/offer-page'

const SITE = process.env.E2E_SITE_URL ?? ''
const db = createServiceClient()

const offers: TestOfferPage[] = []
const pageIds: string[] = []
const slugs: string[] = []
async function offerPage(title: string, options: Omit<Parameters<typeof createTestOfferPage>[0], 'title'> = {}) {
  const offer = await createTestOfferPage({ title: `E2E ${title} ${Date.now()}`, ...options })
  offers.push(offer)
  return offer
}
const newSlug = (name: string) => {
  const slug = `e2e-${name}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  slugs.push(slug)
  return slug
}

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/today')
})
test.afterEach(async () => {
  await db.from('landing_pages').delete().in('slug', slugs)
  await db.from('landing_retired_addresses').delete().in('slug', slugs)
  await db.from('audit_log').delete().in('record_id', pageIds)
  for (const offer of offers.splice(0)) await offer.remove()
  slugs.splice(0)
  pageIds.splice(0)
})

/** What a visitor gets, without following a redirect. */
async function visit(path: string) {
  const answer = await fetch(`${SITE}${path}`, { redirect: 'manual', cache: 'no-store' })
  const location = answer.headers.get('location')
  return { status: answer.status, location: location == null ? null : new URL(location, SITE).href, cache: answer.headers.get('cache-control'), html: await answer.text() }
}
const sitemap = async () => [...(await visit('/sitemap.xml')).html.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]!).pathname)

async function openNewPage(page: Page, country: string, way: string) {
  await page.goto('/pages')
  await page.getByRole('region', { name: country, exact: true }).getByRole('link', { name: 'New page' }).click()
  await page.getByRole('radio', { name: way, exact: true }).click()
}
/** Presses "Create page" and returns the new page's id, from the editor it opens. */
async function create(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Create page' }).click()
  await page.waitForURL(/\/pages\/[0-9a-f-]{36}$/)
  const id = page.url().split('/').at(-1)!
  pageIds.push(id)
  return id
}
const row = async (id: string) => (await db.from('landing_pages').select('*').eq('id', id).single()).data!
const onSite = (page: Page) => page.getByTestId('publish')

test('from a Patagonia offer: made with no link, a guide added, published; a linked page redirects; hidden, deleted', async ({ page }) => {
  const offer = await offerPage('Trout')
  await db.from('experience_pages').update({ region: 'Río Negro' }).eq('id', offer.offerId)
  const { data: guide } = await db.from('guides').select('id, full_name').eq('status', 'active').eq('is_hidden', false).neq('id', '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03').limit(1).single()

  await openNewPage(page, 'Patagonia', 'From an experience')
  await page.getByLabel('Experience').selectOption(offer.offerId)
  await expect(page.getByLabel('Address')).toHaveValue(offer.slug)
  const slug = newSlug('trout')
  await page.getByLabel('Address').fill(slug)
  const id = await create(page)
  const path = `/patagonia/${slug}`
  expect(await row(id)).toMatchObject({ visible: false, experience_id: null, location: null })
  expect((await visit(path)).status).toBe(404)
  const before = await sitemap()
  expect(before).toContain(offer.path)

  // A guide of the page, not of the offer.
  const { data: guides } = await db.from('landing_sections').select('id').eq('page_id', id).eq('type', 'guide_portraits').single()
  await page.goto(`/pages/${id}/sections/${guides!.id}`)
  await page.getByRole('button', { name: /Add/ }).last().click()
  await page.getByRole('combobox').last().selectOption(guide!.id)
  await page.getByRole('button', { name: 'Save section' }).click()
  await expect(page.getByText('Saved. The public page shows the change now.')).toBeVisible()

  await page.goto(`/pages/${id}`)
  await onSite(page).getByRole('button', { name: 'Publish' }).click()
  await expect(onSite(page)).toContainText('Public')
  expect((await visit(path)).status).toBe(200)
  // The offer keeps its own address (FA-A.33).
  expect((await visit(offer.path)).status).toBe(200)
  expect(await sitemap()).toEqual(expect.arrayContaining([path, offer.path]))

  // A page linked to its offer, as they were made before FA-A.33: the offer's address leads to it.
  await onSite(page).getByRole('button', { name: 'Hide' }).click()
  await expect(onSite(page)).toContainText('Hidden')
  await db.from('landing_pages').update({ experience_id: offer.offerId }).eq('id', id)
  await page.reload()
  await onSite(page).getByRole('button', { name: 'Publish' }).click()
  await expect(onSite(page)).toContainText('Public')
  const open = await visit(path)
  expect(open.status).toBe(200)
  expect(open.html).toContain(guide!.full_name.split(' ')[0])
  expect(open.html).toContain('500')
  expect(await visit(`${offer.path}?utm_source=x&gclid=y`)).toMatchObject({ status: 301, location: `${SITE}${path}?utm_source=x&gclid=y`, cache: 'no-store' })
  const during = await sitemap()
  expect(during).toContain(path)
  expect(during).not.toContain(offer.path)
  // Cards lead straight to the page (/trips?country=Argentina itself leads to /patagonia since FA-7.24).
  expect((await visit('/trips')).html).toContain(`href="${path}"`)

  // The offer's old page says where its address leads, and nothing about what visitors see there.
  const redirects = `This address now redirects to ${path}.`
  const version = page.getByRole('radiogroup', { name: 'On the site' })
  const listed = page.locator(`[data-page="${offer.pageId}"]`)
  await page.goto('/pages')
  await expect(listed).toContainText(redirects)
  await listed.click()
  await expect(page.getByTestId('redirect-note')).toHaveText(redirects)
  await expect(page.getByText(`${offer.path} — ${redirects}`)).toBeVisible()
  await expect(version).toHaveCount(0)
  await expect(page.getByText(/old (page|version)|new (page|version) is/i)).toHaveCount(0)
  let warning = ''
  page.once('dialog', dialog => { warning = dialog.message(); void dialog.dismiss() })
  await page.getByRole('button', { name: 'Delete the new version' }).click()
  expect(warning).toContain('lost for good')
  expect(warning).not.toContain('old page')

  await page.goto(`/pages/${id}`)
  await onSite(page).getByRole('button', { name: 'Hide' }).click()
  await expect(onSite(page)).toContainText('Hidden')
  expect((await visit(path)).status).toBe(404)
  expect((await visit(`${offer.path}?utm_source=x`)).status).toBe(200)
  expect(await sitemap()).toContain(offer.path)
  await page.goto(`/pages/${offer.pageId}`)
  await expect(version).toBeVisible()
  await expect(page.getByTestId('redirect-note')).toHaveCount(0)
  await page.goto(`/pages/${id}`)

  // Once public, so after the deletion its address leads to the country.
  page.once('dialog', dialog => { void dialog.dismiss() })
  await page.getByRole('button', { name: 'Delete page' }).click()
  expect(await row(id)).not.toBeNull()
  let asked = ''
  page.once('dialog', dialog => { asked = dialog.message(); void dialog.accept() })
  await page.getByRole('button', { name: 'Delete page' }).click()
  await page.waitForURL('**/pages')
  expect(asked).toContain('lost for good')
  expect(await visit(`${path}?utm_source=x`)).toMatchObject({ status: 301, location: `${SITE}/patagonia?utm_source=x` })

  // A new page at the same address is served instead.
  await openNewPage(page, 'Patagonia', 'Blank')
  await page.getByLabel('Address').fill(slug)
  await create(page)
  await onSite(page).getByRole('button', { name: 'Publish' }).click()
  await expect(onSite(page)).toContainText('Public')
  expect((await visit(path)).status).toBe(200)
})

test('blank: a page with the shared texts, its own guides, questions and form, and no offer', async ({ page }) => {
  await openNewPage(page, 'Patagonia', 'Blank')
  await page.getByLabel('Address').fill('Trout Week')
  await page.getByRole('button', { name: 'Create page' }).click()
  await expect(page.getByRole('alert').first()).toBeVisible()
  const slug = newSlug('blank')
  await page.getByLabel('Address').fill(slug)
  const id = await create(page)
  expect(await row(id)).toMatchObject({ visible: false, experience_id: null })
  const { data } = await db.from('landing_sections').select('id, type').eq('page_id', id).order('position')
  expect(data!.map(s => s.type)).toEqual(['offer_summary', 'guide_portraits', 'step_cards', 'faq', 'inquiry_form'])

  // The words of "Your guides" and "Good to know" are shared; the guide, the name on the card and the question are the page's (FA-7.25).
  const section = (type: string) => `/pages/${id}/sections/${data!.find(s => s.type === type)!.id}`
  const save = async () => {
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/^Saved/)).toBeVisible()
  }
  await page.goto(section('guide_portraits'))
  await page.getByRole('button', { name: 'Add item' }).click()
  await page.getByLabel('Guide*').selectOption('9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03')
  await page.getByLabel('Name on the page').fill('Marek')
  await save()
  await page.goto(section('faq'))
  await page.getByRole('button', { name: 'Add item' }).click()
  await page.getByLabel('Question*').fill('Is lunch included?')
  await page.getByLabel('Answer*').fill('Yes, on the full day.')
  await save()
  await page.goto(`/pages/${id}`)
  const opened = page.waitForEvent('popup')
  await page.getByRole('link', { name: 'Preview' }).first().click()
  const preview = await opened
  for (const text of ['Independent local guides', 'Marek', 'Is lunch included?', 'How booking works', 'Price on request']) {
    await expect(preview.getByText(text).first(), text).toBeVisible()
  }

  // Never public: its address can still change; a reserved one is refused (FA-A.33).
  const address = page.getByTestId('page-address')
  await address.getByLabel('Address').fill('preview')
  await address.getByRole('button', { name: 'Change' }).click()
  await expect(address.getByRole('alert')).toContainText('used by the site itself')
  slugs.push(`${slug}-new`)
  await address.getByLabel('Address').fill(`${slug}-new`)
  await address.getByRole('button', { name: 'Change' }).click()
  await expect(address.getByRole('button', { name: 'Change' })).toBeDisabled()
  expect(await row(id)).toMatchObject({ slug: `${slug}-new` })
})

test('duplicates have no offer; two pages of one offer are public at once', async ({ page }) => {
  const offer = await offerPage('Twice')
  const { data: iceland } = await db.from('landing_pages').select('id, h1').eq('hub_slug', 'iceland').eq('slug', 'day-trips').single()
  const types = async (id: string) => (await db.from('landing_sections').select('type').eq('page_id', id).order('position')).data!.map(s => s.type)

  await openNewPage(page, 'Patagonia', 'Duplicate')
  await expect(page.getByText('Linked experience')).toHaveCount(0)
  await page.getByLabel('Page to duplicate').selectOption(iceland!.id)
  await page.getByLabel('Address').fill(newSlug('copy'))
  const plain = await create(page)
  expect(await row(plain)).toMatchObject({ hub_slug: 'patagonia', visible: false, experience_id: null, h1: iceland!.h1 })
  expect(await types(plain)).toEqual(await types(iceland!.id))

  const paths: string[] = []
  for (const way of ['From an experience', 'Duplicate'] as const) {
    await openNewPage(page, 'Patagonia', way)
    if (way === 'Duplicate') await page.getByLabel('Page to duplicate').selectOption(offer.pageId)
    else await page.getByLabel('Experience').selectOption(offer.offerId)
    const slug = newSlug('twin')
    await page.getByLabel('Address').fill(slug)
    const id = await create(page)
    expect(await row(id)).toMatchObject({ experience_id: null })
    await onSite(page).getByRole('button', { name: 'Publish' }).click()
    await expect(onSite(page)).toContainText('Public')
    paths.push(`/patagonia/${slug}`)
  }
  for (const path of [...paths, offer.path]) expect((await visit(path)).status, path).toBe(200)
})

test('RED: refusals: a taken address, a linked page with no form, a public page and a country’s page cannot be deleted', async ({ page }) => {
  const unready = await offerPage('unready', { ready: false })
  await openNewPage(page, 'Iceland', 'Blank')
  for (const [slug, text] of [['day-trips', 'There is already a page at /iceland/day-trips.'], ['preview', 'preview']] as const) {
    await page.getByLabel('Address').fill(slug)
    await page.getByRole('button', { name: 'Create page' }).click()
    await expect(page.getByRole('alert').filter({ hasText: text })).toBeVisible()
  }

  await openNewPage(page, 'Patagonia', 'From an experience')
  await page.getByLabel('Experience').selectOption(unready.offerId)
  await page.getByLabel('Address').fill(newSlug('unready'))
  const id = await create(page)
  await db.from('landing_pages').update({ experience_id: unready.offerId }).eq('id', id)
  await page.reload()
  await onSite(page).getByRole('button', { name: 'Publish' }).click()
  await expect(onSite(page)).toContainText('no visible inquiry form')
  expect((await row(id)).visible).toBe(false)

  const { data: hub } = await db.from('landing_pages').select('id').eq('kind', 'hub').eq('hub_slug', 'patagonia').single()
  const { data: open } = await db.from('landing_pages').select('id').eq('hub_slug', 'iceland').eq('slug', 'example').single()
  for (const pageId of [hub!.id, open!.id]) {
    await page.goto(`/pages/${pageId}`)
    await expect(page.getByRole('heading', { name: 'Sections' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Delete (page|the new version)/ })).toHaveCount(0)
  }
})

test('an offer’s page version nobody sees is deleted; the old offer page stays', async ({ page }) => {
  const offer = await offerPage('version')
  await page.goto(`/pages/${offer.pageId}`)
  page.once('dialog', dialog => { expect(dialog.message()).toContain('Visitors still see the old page'); void dialog.accept() })
  await page.getByRole('button', { name: 'Delete the new version' }).click()
  await page.waitForURL('**/pages')
  expect((await db.from('landing_pages').select('id').eq('id', offer.pageId).maybeSingle()).data).toBeNull()
  expect((await visit(offer.path)).status).toBe(200)
})
