/**
 * Follow-ups (FA-A.47): the due one is drafted, sent by the site's fake mail and leaves "Dziś"; the "Went
 * silent" tab; "No follow-up". A real browser, the real panel and site, the local database.
 */
import { expect, test, type Page } from '@playwright/test'
import { warsawDayOf } from '@fa/core/inquiries/follow-up'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'

let inquiries: Awaited<ReturnType<typeof createTestInquiries>>
const db = createServiceClient()
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

test.beforeEach(async ({ page }) => {
  const tag = `E2E follow-up ${Date.now()}`
  const quiet = [{ who: 'client' as const, at: ago(40), body: 'We dream of Iceland' }, { who: 'us' as const, at: ago(39), body: 'Which dates?' }]
  inquiries = await createTestInquiries([
    { row: { angler_name: `${tag} Due`, status: 'qualifying' }, messages: [
      { who: 'client', at: ago(9), body: 'We dream of Iceland' }, { who: 'us', at: ago(8), body: 'Which dates?' }, { who: 'us', at: ago(5), body: 'What still feels open?' },
    ] },
    { row: { angler_name: `${tag} Silent`, status: 'lost', lost_reason_code: 'client_silent' }, messages: quiet },
    { row: { angler_name: `${tag} No`, status: 'lost', lost_reason_code: 'price' }, messages: quiet },
  ])
  const { error } = await db.from('inquiry_events').insert({
    inquiry_id: inquiries.ids[1], type: 'status.changed', from_status: 'offer_presented', to_status: 'lost', actor_kind: 'system', source: 'cron',
    occurred_at: ago(16), payload: { last_follow_up_on: warsawDayOf(Date.now()) },
  })
  expect(error).toBeNull()
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/today')
  await page.goto('/inquiries')
})
test.afterEach(async () => { await inquiries.remove() })

const row = (page: Page, index: number) => page.locator(`[data-inquiry="${inquiries.ids[index]}"]`)

test('a due follow-up: drafted, sent, and out of "Dziś"', async ({ page }) => {
  await expect(row(page, 0)).toContainText('Follow-up 2 of 3 · silent 9 days')
  await expect(row(page, 0)).toContainText('our last message 5 days ago')
  await page.goto(`/inquiries/${inquiries.ids[0]}`)
  const reply = page.getByRole('region', { name: 'Reply' })
  const kind = reply.getByRole('combobox', { name: 'Draft' })
  const draft = reply.getByRole('textbox', { name: 'Message' })
  await expect(kind).toHaveValue('2')

  // Another step and an ordinary reply are one choice away.
  await kind.selectOption('Ordinary reply')
  await reply.getByRole('button', { name: 'Generate draft' }).click()
  await expect(draft).not.toHaveValue('')
  await expect(draft).not.toHaveValue(/follow-up/)
  await kind.selectOption('Follow-up 2 of 3')
  await reply.getByRole('button', { name: 'Generate draft' }).click()
  await reply.getByRole('button', { name: 'Replace it' }).click()
  await expect(draft).toHaveValue(/for follow-up 2 of 3/)

  await draft.fill('What would have to be different?')
  await reply.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByRole('region', { name: 'Conversation' })).toContainText('What would have to be different?')

  const { data } = await db.from('inquiry_events').select('payload').eq('inquiry_id', inquiries.ids[0]).eq('type', 'message.sent').single()
  expect(data?.payload).toMatchObject({ follow_up: 2 })
  await page.goto('/inquiries?tab=active')
  await expect(row(page, 0)).toBeVisible()
  await page.goto('/inquiries')
  await expect(page.locator('[data-tab="silent"]')).toBeVisible()
  await expect(row(page, 0)).toHaveCount(0)
})

test('"Went silent": its own tab and label, the last follow-up in "Dziś" until "No follow-up"', async ({ page }) => {
  await expect(row(page, 1)).toContainText('Last follow-up')
  await expect(row(page, 2)).toHaveCount(0)
  await page.locator('[data-tab="silent"]').click()
  await expect(row(page, 1)).toContainText('Went silent')
  await expect(row(page, 1)).toContainText('Offer presented')
  await expect(row(page, 2)).toHaveCount(0)

  await page.goto(`/inquiries/${inquiries.ids[1]}`)
  await expect(page.getByRole('region', { name: 'Reply' }).getByRole('combobox', { name: 'Draft' })).toHaveValue('last')
  await page.getByRole('button', { name: 'No follow-up' }).click()
  await expect(page.getByText('no last follow-up')).toBeVisible()
  await expect(page.getByRole('button', { name: 'No follow-up' })).toHaveCount(0)
  await page.goto('/inquiries')
  await expect(page.locator('[data-tab="silent"]')).toBeVisible()
  await expect(row(page, 1)).toHaveCount(0)
  await page.goto('/inquiries?tab=silent')
  await expect(row(page, 1)).toBeVisible()
})
