/** Destinations and Quality as the team uses them (FA-A.41), in a real browser. */
import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { addDays } from '@fa/core/inquiries/care'
import { warsawToday } from '@fa/core/inquiries/dates'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'

const db = createServiceClient()
const STAFF_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const TODAY = warsawToday()

async function signIn(page: Page, who: 'admin' | 'staff') {
  await page.context().clearCookies()
  await page.goto('/login')
  await page.getByLabel('Email address').fill(`${who}@seed.test`)
  await page.getByLabel('Password').fill(`seed-${who}-password-2026`)
  await page.getByLabel('Password').press('Enter')
  await page.waitForURL('**/today')
}

const sent = async (id: string) => (await db.from('messages').select('id').eq('inquiry_id', id)).data
const box = (page: Page) => page.getByRole('region', { name: 'Reply' }).getByLabel('Message')

test('"Ask for a review" opens the ready message, also when the contact was ticked without the link; only "Send" sends it', async ({ page }) => {
  const name = `Rita E2E${randomUUID().slice(0, 6)}`
  const { ids: [id], remove } = await createTestInquiries([{ row: { angler_name: name, status: 'completed', stage_reached: 'deposit_paid', deposit_paid_at: '2026-01-10T10:00:00Z' } }])
  try {
    for (const { error } of [
      await db.rpc('care_confirm_dates', { p_inquiry_id: id, p_actor: STAFF_ID, p_start: addDays(TODAY, -6), p_end: addDays(TODAY, -2) }),
      await db.rpc('care_mark_done', { p_inquiry_id: id, p_actor: STAFF_ID, p_contact: 'after_trip' }),
    ]) if (error != null) throw new Error(error.message)

    await signIn(page, 'staff')
    // An ordinary way to the card, from Inquiries: the box is empty, and so it is from "Opieka"'s address, whose contact is done.
    for (const path of [`/inquiries/${id}`, `/inquiries/${id}?message=after-trip`, `/inquiries/${id}?message=other`]) {
      await page.goto(path)
      await expect(box(page)).toHaveValue('')
    }

    await page.goto('/quality')
    const row = page.locator(`[data-table=ask] [data-client="${id}"]`)
    await expect(row.locator('[data-link=not-sent]')).toBeVisible()
    await row.getByRole('link', { name }).click()
    await expect(box(page)).toHaveValue(/^Hi Rita,[\s\S]*https:\/\/www\.trustpilot\.com\/review\/fjordanglers\.com/)
    expect(await sent(id)).toEqual([])
    await page.goto('/quality')
    expect(await sent(id)).toEqual([])

    await row.getByRole('link', { name }).click()
    await expect(box(page)).toHaveValue(/trustpilot/)
    await page.getByRole('region', { name: 'Reply' }).getByRole('button', { name: 'Send' }).click()
    await expect(page.getByText(/Review link sent/).first()).toBeVisible()
    await expect(box(page)).toHaveValue('')
    expect(await sent(id)).toHaveLength(1)
    const { data: links } = await db.from('inquiry_events').select('actor_id').eq('inquiry_id', id).eq('type', 'review.link_sent')
    expect(links).toEqual([{ actor_id: STAFF_ID }])
    await page.goto('/quality')
    await expect(row.locator('[data-link=sent]')).toBeVisible()
  } finally {
    await remove()
  }
})

test('a gap leads to the guide without a price list, and the period of "Compare" stays in the address', async ({ page }) => {
  const id = randomUUID()
  const name = `Gap Guide ${id.slice(0, 6)}`
  const { error } = await db.from('guides').insert({ id, full_name: name, country: 'Denmark', slug: `e2e-${id}`, status: 'active', is_hidden: true })
  if (error != null) throw new Error(error.message)
  try {
    await signIn(page, 'staff')
    await page.goto('/destinations')
    const compare = page.getByRole('region', { name: 'Compare' })
    await compare.getByRole('combobox').selectOption('all_time')
    await page.waitForURL('**/destinations?period=all_time')
    await expect(compare.locator('table [data-country=Denmark]')).toContainText('€')

    await page.locator('table [data-country=Denmark]').getByRole('link', { name }).click()
    await page.waitForURL(`**/guides/${id}?tab=prices`)
    await expect(page.getByRole('heading', { name })).toBeVisible()
  } finally {
    await db.from('guides').delete().eq('id', id)
  }
})
