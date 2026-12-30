/**
 * A guide's public profile from the new panel to the public site (FA-A.33, FA-A.45): a real browser signed in as
 * staff, both apps, the local database and storage. The site is a production build with its real cache.
 */
import { expect, test, type Page } from '@playwright/test'
import { createTestGuide, localPsql } from '@fa/db/testing/guide-facts'
import { createTestOfferPage } from '@fa/db/testing/offer-page'
import { createServiceClient } from '@fa/db/server'

const STAFF_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const SITE = process.env.E2E_SITE_URL ?? ''
const JPG = { name: 'river.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]) }

const sql = (query: string) => {
  const r = localPsql(query)
  if (!r.ok) throw new Error(r.err)
  return r.out
}
/** What a visitor gets: no session, no browser cache. */
const site = async (path: string) => {
  const answer = await fetch(`${SITE}${path}`, { cache: 'no-store' })
  return { status: answer.status, html: await answer.text() }
}

const cleanups: (() => Promise<void>)[] = []
test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/today')
})
test.afterEach(async () => { for (const clean of cleanups.splice(0).reverse()) await clean() })

async function removeGuide(id: string) {
  const photos = createServiceClient().storage.from('guide-photos')
  const { data } = await photos.list(id)
  if (data != null && data.length > 0) await photos.remove(data.map(o => `${id}/${o.name}`))
  sql(`delete from public.guides where id = '${id}';
       delete from public.audit_log where record_id = '${id}' or coalesce(new_data, old_data)->>'guide_id' = '${id}'`)
}

async function visibleOfferPage(title: string) {
  const offer = await createTestOfferPage({ title, visible: true })
  cleanups.push(offer.remove)
  return offer
}

const onSite = (page: Page) => page.getByRole('region', { name: 'On the site' })
const save = async (page: Page) => {
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
}

/** Chosen in "Your guides" of the page, in the page editor. */
async function chooseOnPage(page: Page, offer: Awaited<ReturnType<typeof visibleOfferPage>>, guideId: string) {
  await page.goto(`/pages/${offer.pageId}/sections/${(await offer.sectionIds())[0]}`)
  await page.getByRole('button', { name: /Add/ }).last().click()
  await page.getByRole('combobox').last().selectOption(guideId)
  await page.getByRole('button', { name: 'Save section' }).click()
  await expect(page.getByText('Saved. The public page shows the change now.')).toBeVisible()
}

test('a new guide: profile with a photo, shown on the site, chosen on a page, then hidden again', async ({ page }) => {
  const stamp = Date.now()
  const first = `Aslaug${stamp}`
  const address = `/guides/aslaug${stamp}-fjell-norway`
  const offer = await visibleOfferPage(`E2E A33 new ${stamp}`)
  expect((await site(offer.path)).html).not.toContain(first)

  await page.goto('/guides')
  await page.getByRole('link', { name: 'New guide' }).click()
  await page.getByLabel('Name', { exact: true }).fill(`${first} Fjell`)
  await page.getByLabel('Country').selectOption('Norway')
  await page.getByText('Sea Trout', { exact: true }).click()
  await expect(page.getByLabel('Profile address')).toHaveValue(`aslaug${stamp}-fjell-norway`)
  await page.getByRole('button', { name: 'Create guide' }).click()
  await page.waitForURL(/\/guides\/[0-9a-f-]{36}\/profile$/)
  const id = page.url().split('/').at(-2)!
  cleanups.push(() => removeGuide(id))
  await expect(onSite(page)).toContainText('Not on the site')
  expect((await site(address)).status).toBe(404)

  const photo = page.getByRole('group', { name: 'Profile photo', exact: true })
  await photo.getByRole('button', { name: 'Choose' }).click()
  await photo.getByLabel(/Add a new one/).setInputFiles(JPG)
  await expect(photo.getByRole('img', { name: 'Profile photo now' })).toHaveAttribute('src', new RegExp(`guide-photos/${id}/`))
  await page.getByLabel('Description').fill('Thirty seasons on the river.')
  await onSite(page).getByRole('button', { name: 'Show on the site' }).click()
  await expect(onSite(page)).toContainText('Save the profile first')
  await save(page)
  await onSite(page).getByRole('button', { name: 'Show on the site' }).click()
  await expect(onSite(page)).toContainText(address)

  const profile = await site(address)
  expect(profile.status).toBe(200)
  for (const text of [`${first} Fjell`, 'Thirty seasons on the river.', `guide-photos%2F${id}`]) expect(profile.html).toContain(text)
  expect((await site('/guides')).status).toBe(200)

  await chooseOnPage(page, offer, id)
  expect((await site(offer.path)).html).toContain(first)
  expect((await site('/sitemap.xml')).html).toContain(address)

  // The page names the guide now, so it is their trip by itself; another one is attached by hand.
  const other = await visibleOfferPage(`E2E A45 other ${stamp}`)
  expect((await site(address)).html).toContain(offer.path)
  await page.goto(`/guides/${id}/profile`)
  const trips = page.getByRole('region', { name: 'Trips' })
  await expect(trips.getByRole('list', { name: 'Attached trips' })).toContainText(offer.path)
  await trips.getByLabel('Attach a trip').selectOption(other.pageId)
  await save(page)
  const withBoth = (await site(address)).html
  for (const path of [offer.path, other.path]) expect(withBoth).toContain(path)

  await page.getByRole('button', { name: 'Hide from the site' }).click()
  const ask = page.getByRole('alertdialog')
  await expect(ask).toContainText(offer.path)
  expect((await site(address)).status).toBe(200)
  await ask.getByRole('button', { name: 'Hide anyway' }).click()
  await expect(onSite(page)).toContainText('Not on the site')
  expect((await site(address)).status).toBe(404)
  expect((await site(offer.path)).html).not.toContain(first)
  expect((await site('/sitemap.xml')).html).not.toContain(address)

  expect(sql(`select count(*) || ' ' || count(distinct changed_by) || ' ' || min(changed_by::text) from public.audit_log where table_name = 'guides' and record_id = '${id}' and changed_by is not null`))
    .toBe(`4 1 ${STAFF_ID}`)
})

test('a guide who was waiting and hidden: from the card to the site and to a page', async ({ page }) => {
  const stamp = Date.now()
  const guide = await createTestGuide(`Torbjorn${stamp} Elv`)
  cleanups.push(() => removeGuide(guide.id))
  sql(`update public.guides set is_hidden = true where id = '${guide.id}'`)
  const offer = await visibleOfferPage(`E2E A33 waiting ${stamp}`)

  await page.goto(`/guides/${guide.id}`)
  await page.getByRole('link', { name: 'Public profile' }).click()
  await page.waitForURL(`**/guides/${guide.id}/profile`)
  // No address yet: showing the guide gives them one.
  await onSite(page).getByRole('button', { name: 'Show on the site' }).click()
  await expect(onSite(page)).toContainText(`/guides/torbjorn${stamp}-elv-norway`)
  expect((await site(`/guides/torbjorn${stamp}-elv-norway`)).status).toBe(200)

  await chooseOnPage(page, offer, guide.id)
  expect((await site(offer.path)).html).toContain(`Torbjorn${stamp}`)
})
