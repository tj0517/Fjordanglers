/**
 * The Clients tab of the guide app (FA-M.23) on the production build of the site: two guides signed in
 * in a real browser, and the whole responses searched — the page and the React data behind it. Only the
 * production build tells: in development React adds the props of server components to that data.
 */
import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { confirmTripDates } from '@fa/core/inquiries/care-write'
import { assignGuide, setGuideAmount } from '@fa/core/inquiries/client-ready-write'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser, type RoleTestUser } from '@fa/db/testing/role-user'

const site = process.env.E2E_SITE_URL ?? ''
const db = createServiceClient()
const [guideA, guideB] = [randomUUID(), randomUUID()]
let users: RoleTestUser[] = []
let inquiries: Awaited<ReturnType<typeof createTestInquiries>>
let id = ''

/** On the card of guide A only. */
const PHONE = '3545550199'
const EMAIL = 'fay-contact'
const AMOUNT = /EUR[\s\u00a0]2[\s\u00a0]000|200000/
/** On no page: the client's price, our commission, the deposit — as stored and as anyone would write them. */
const OURS = [/7[\s,.\u00a0]?654/, /765432/, /1[\s,.\u00a0]?357/, /135791/, /2[\s,.\u00a0]?468/, /246813/, /internal_|commission|deposit/i]

test.beforeAll(async () => {
  users = await Promise.all([createRoleTestUser('guide'), createRoleTestUser('guide')])
  const { error } = await db.from('guides').insert([guideA, guideB].map((guide, i) => ({
    id: guide, user_id: users[i].id, full_name: `E2E Clients ${i}`, country: 'Iceland', slug: `e2e-${guide}`, terms_accepted_at: new Date().toISOString(),
  })))
  if (error != null) throw new Error(error.message)
  inquiries = await createTestInquiries([{ row: {
    angler_name: 'Fay E2E', angler_email: `${EMAIL}@seed.test`, angler_phone: '+354 555 0199', trip_country: 'Iceland', party_size: 4,
    status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z', internal_deal_total_eur: 7654.32, internal_commission_eur: 1357.91,
    deposit_amount_cents: 246813, deposit_currency: 'EUR', deposit_eur_rate: 1, deposit_eur_rate_at: '2026-12-01',
  } }])
  id = inquiries.ids[0]
  const actor = { kind: 'admin' as const, id: users[0].id }
  const assignmentNo = async () => (await db.from('inquiries').select('guide_assignment_no').eq('id', id).single()).data?.guide_assignment_no ?? -1
  await assignGuide(db, id, { guideId: guideA, assignmentNo: await assignmentNo(), actor })
  await confirmTripDates(db, id, { start: '2099-05-06', end: '2099-05-09', actor })
  await setGuideAmount(db, id, { form: { amount: '2000', currency: 'EUR', lines: [{ name: 'Guiding', amount: '1600' }, { name: 'Boat', amount: '400' }] }, assignmentNo: await assignmentNo(), actor })
})
test.afterAll(async () => {
  await inquiries.remove()
  await db.from('guides').delete().in('id', [guideA, guideB])
  await Promise.all(users.map(u => u.remove()))
})

async function signIn(page: Page, user: RoleTestUser) {
  await page.goto(`${site}/login`)
  await page.locator('input[type="email"]').fill(user.email)
  await page.locator('input[type="password"]').fill(user.password)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL('**/dashboard/trips')
}

/** The document with the React data written into it, and the data alone, as a click on a link asks for it. */
async function responses(page: Page, path: string): Promise<{ document: string; data: string }> {
  const [document, data] = await Promise.all([
    page.request.get(`${site}${path}`), page.request.get(`${site}${path}`, { headers: { RSC: '1' } }),
  ])
  expect(data.headers()['content-type']).toContain('text/x-component')
  const clean = (text: string) => text.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'ID')
  const [html, flight] = [clean(await document.text()), clean(await data.text())]
  expect(html).toContain('self.__next_f.push')
  return { document: html, data: flight }
}

test('guide A: none of our numbers in either response; the list has no phone, email or amount', async ({ page }) => {
  await signIn(page, users[0])
  const [list, card] = [await responses(page, '/dashboard/clients'), await responses(page, `/dashboard/clients/${id}`)]
  for (const text of Object.values(list)) {
    expect(text).toContain('Fay E2E')
    for (const never of [PHONE, '555 0199', EMAIL, AMOUNT]) expect(text).not.toMatch(never)
  }
  for (const text of Object.values(card)) {
    // The search does find what is there.
    for (const shown of ['Fay E2E', PHONE, EMAIL, AMOUNT]) expect(text).toMatch(shown)
  }
  for (const text of [...Object.values(list), ...Object.values(card)]) {
    for (const ours of OURS) expect(text).not.toMatch(ours)
  }
})

test('RED: guide B: not on the list, and the address says "not found" with nothing of the client in it', async ({ page }) => {
  await signIn(page, users[1])
  await page.goto(`${site}/dashboard/clients`)
  await expect(page.getByTestId('clients-empty')).toHaveText('No clients yet. Confirmed trips will show up here.')
  await page.goto(`${site}/dashboard/clients/${id}`)
  await expect(page.getByText('This page could not be found.')).toBeVisible()

  for (const path of ['/dashboard/clients', `/dashboard/clients/${id}`]) {
    for (const text of Object.values(await responses(page, path))) {
      for (const never of ['Fay E2E', PHONE, EMAIL, AMOUNT, '2099', ...OURS]) expect(text).not.toMatch(never)
    }
  }
})

test('RED: signed out, both pages lead to the login page', async ({ page }) => {
  for (const path of ['/dashboard/clients', `/dashboard/clients/${id}`]) {
    await page.goto(`${site}${path}`)
    expect(new URL(page.url()).pathname).toBe('/login')
    expect(new URL(page.url()).searchParams.get('next')).toBe(path)
  }
})
