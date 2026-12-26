/**
 * The offer in the guide app and "Notify guide" (FA-M.24), the whole way in a real browser on the real
 * panel, site and database. The model is the site's local fake; so are the push services (PUSH_DEV_FAKE):
 * a device whose address ends in "-fails" is not reached. The whole responses of the site are searched
 * on its production build, for the reason guide-clients.spec.ts gives. Everything here is invented.
 */
import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { offerPdf } from '@fa/core/testing/offer-files'
import { addTestDevices, addTestOffer, assignTestGuide, confirmTestAmount, PAID_TRIP, showToGuide } from '@fa/core/testing/guide-offer'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const site = process.env.E2E_SITE_URL ?? ''
const db = createServiceClient()
const actor = { kind: 'admin' as const, id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const DATES = { start: '2099-05-06', end: '2099-05-09' }
/** The offer's own dates and what nobody confirmed: on no page of the guide. */
const NEVER = /2031-|Aug|Farm by the river|UNTICKED|LATER|Trip offer\.pdf|client-offers/

let users: RoleTestUser[] = []
let guides: string[] = []
let inquiries: Awaited<ReturnType<typeof createTestInquiries>>
let id = ''

test.beforeEach(async () => {
  users = await Promise.all([createRoleTestUser('guide'), createRoleTestUser('guide')])
  guides = [randomUUID(), randomUUID(), randomUUID()]
  await db.from('guides').insert(['Kari Example', 'Ola Example', 'Nils Example'].map((name, i) => ({
    id: guides[i], user_id: users[i]?.id ?? null, full_name: name, country: 'Iceland', slug: `e2e-${guides[i]}`, terms_accepted_at: new Date().toISOString(),
  }))).throwOnError()
  inquiries = await createTestInquiries([{ row: { ...PAID_TRIP, angler_name: 'Olga E2E', trip_country: 'Iceland', party_size: 4 } }])
  id = inquiries.ids[0]
})
test.afterEach(async () => {
  const { data: files } = await db.from('client_offer_files').select('path').eq('inquiry_id', id)
  if (files?.length) await db.storage.from('client-offers').remove(files.map(f => f.path))
  await inquiries.remove()
  await db.from('guides').delete().in('id', guides)
  await Promise.all(users.map(u => u.remove()))
})

async function openPanel(page: Page) {
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/today')
  await page.goto(`/inquiries/${id}?tab=offer`)
}
async function openApp(page: Page, user: RoleTestUser) {
  await page.goto(`${site}/login`)
  await page.locator('input[type="email"]').fill(user.email)
  await page.locator('input[type="password"]').fill(user.password)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL('**/dashboard/trips')
}
const offerCard = (page: Page) => page.getByRole('region', { name: 'Client offer' })
const field = (page: Page, name: string) => page.getByRole('region', { name: 'Read from the file' }).getByRole('listitem', { name, exact: true })
const notify = (page: Page) => offerCard(page).getByRole('button', { name: 'Notify guide' })
const copyLink = (page: Page) => offerCard(page).getByRole('button', { name: 'Copy link' })
const sent = async () => (await db.from('inquiry_events').select('actor_id, payload').eq('inquiry_id', id).eq('type', 'guide.offer_push_sent').throwOnError()).data

/** The document with the React data in it, and the data alone, without ids and without Sentry's two tags of random numbers. */
async function responses(page: Page, path: string): Promise<string[]> {
  const answers = await Promise.all([page.request.get(`${site}${path}`), page.request.get(`${site}${path}`, { headers: { RSC: '1' } })])
  return Promise.all(answers.map(async a => (await a.text())
    .replace(/<meta name="(sentry-trace|baggage)"[^>]*>/g, '').replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'ID')))
}

test('file → reading → pick a house → Confirm → the guide’s card → Notify guide', async ({ page, browser }) => {
  await showToGuide(db, id, { guideId: guides[0], dates: DATES, actor })
  await addTestDevices(db, users[0].id, ['-a', '-b-fails'])
  const guidePage = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  await openApp(guidePage, users[0])

  await openPanel(page)
  await offerCard(page).getByRole('checkbox', { name: 'This client has a custom offer' }).check()
  await offerCard(page).getByLabel('Offer file to upload').setInputFiles({ name: 'Trip offer.pdf', mimeType: 'application/pdf', buffer: Buffer.from(offerPdf([
    ['Dates: 2031-08-01/2031-08-04', 'Plan: Day one on the river', 'Waters: UNTICKED water'], ['House: Farm by the river', 'House: Lodge at the lake'],
  ])) })
  await field(page, 'House').getByRole('button', { name: 'Pick one' }).click()
  await field(page, 'House').getByRole('button', { name: 'Pick', exact: true }).nth(1).click()
  for (const name of ['Dates', 'Plan', 'House']) await field(page, name).getByRole('checkbox').check()
  await expect(offerCard(page)).toContainText('3 of 11 confirmed')
  await expect(notify(page)).toBeDisabled()
  await expect(offerCard(page)).toContainText('Confirm the offer first')
  await offerCard(page).getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(notify(page)).toBeEnabled()
  await expect(copyLink(page)).toBeVisible()
  await expect(offerCard(page)).not.toContainText('Last notified')
  expect(await sent()).toEqual([])

  await guidePage.goto(`${site}/dashboard/clients`)
  await expect(guidePage.getByText('4 anglers · Iceland · Offer')).toBeVisible()
  await guidePage.getByRole('link', { name: /Olga E2E/ }).click()
  const offer = guidePage.getByTestId('client-offer')
  await expect(offer.getByRole('heading', { name: 'The offer' })).toBeVisible()
  await expect(offer.locator('dt')).toHaveText(['Plan', 'House'])
  await expect(offer.locator('dd')).toHaveText(['Day one on the river', 'Lodge at the lake'])

  await notify(page).click()
  await expect(offerCard(page)).toContainText(/Last notified .+ by /)
  await expect.poll(sent).toHaveLength(1)
  expect((await sent())[0]).toMatchObject({ payload: { guide_id: guides[0], sent: 1, failed: 1, removed: 0 } })
  await notify(page).click()
  await expect.poll(sent).toHaveLength(2)
  await page.goto(`/inquiries/${id}?tab=history`)
  await expect(page.getByText('Guide notified about the offer')).toHaveCount(2)
})

test('each reason beside the button, the link, and a send that fails', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await addTestOffer(db, id, { fields: { lodging: 'Lodge at the lake' }, actor })
  await openPanel(page)
  const shows = async (reason: string | null, link: boolean) => {
    await page.reload()
    if (reason != null) await expect(offerCard(page)).toContainText(reason)
    await expect(notify(page)).toBeEnabled({ enabled: reason == null })
    await expect(copyLink(page)).toHaveCount(link ? 1 : 0)
  }
  await shows('The guide can\'t see this client yet', false)
  await showToGuide(db, id, { guideId: guides[2], dates: DATES, actor })
  await shows('Nils Example has no account', false)
  await assignTestGuide(db, id, guides[0], actor)
  await confirmTestAmount(db, id, actor)
  await shows('Kari Example has notifications off', true)
  await copyLink(page).click()
  await expect(offerCard(page).getByRole('button', { name: 'Copied' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${site}/dashboard/clients/${id}`)

  await addTestDevices(db, users[0].id, ['-fails'])
  await shows(null, true)
  await notify(page).click()
  await expect(offerCard(page)).toContainText('The notification didn\'t go out. Try again.')
  await expect(offerCard(page)).not.toContainText('Last notified')
  expect(await sent()).toEqual([])
})

for (const dates of [DATES, 'voucher'] as const) {
  test(`RED: ${dates === 'voucher' ? 'a voucher' : 'a trip with dates'}: the offer’s dates and what was not confirmed are in no response; another guide gets nothing`, async ({ page, browser }) => {
    await showToGuide(db, id, { guideId: guides[0], dates, actor })
    const offer = await addTestOffer(db, id, {
      fields: { dates: '2031-08-01/2031-08-04', lodging: 'Lodge at the lake', area: 'UNTICKED water' }, ticked: ['dates', 'lodging'], actor,
    })
    await offer.type('lodging', 'LATER house')
    await openApp(page, users[0])
    for (const text of await responses(page, `/dashboard/clients/${id}`)) {
      expect(text).toContain('Lodge at the lake')
      expect(text).not.toMatch(NEVER)
    }
    for (const text of await responses(page, '/dashboard/clients')) {
      expect(text).toContain('Iceland · Offer')
      expect(text).not.toMatch(NEVER)
      expect(text).not.toContain('Lodge at the lake')
    }

    const other = await (await browser.newContext()).newPage()
    await openApp(other, users[1])
    for (const path of ['/dashboard/clients', `/dashboard/clients/${id}`]) {
      for (const text of await responses(other, path)) {
        for (const never of ['Olga E2E', 'Lodge at the lake', '· Offer', 'The offer', NEVER]) expect(text).not.toMatch(never)
      }
    }
  })
}
