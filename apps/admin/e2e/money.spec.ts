/** Money as the owner uses it (FA-A.40): the forms of Finances, Ads and the client's card in a real browser. */
import { expect, test, type Page } from '@playwright/test'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'

const db = createServiceClient()

async function signIn(page: Page, who: 'admin' | 'staff') {
  await page.context().clearCookies()
  await page.goto('/login')
  await page.getByLabel('Email address').fill(`${who}@seed.test`)
  await page.getByLabel('Password').fill(`seed-${who}-password-2026`)
  await page.getByLabel('Password').press('Enter')
  await page.waitForURL('**/today')
}

test('costs: a refused amount keeps what was typed; a fee is added, gets a new amount and is switched off', async ({ page }) => {
  const name = `E2E fee ${Date.now()}`
  try {
    await signIn(page, 'admin')
    await page.goto('/finances')
    await page.getByRole('button', { name: 'Add a fixed fee' }).click()
    const form = page.getByRole('form', { name: 'New fixed fee' })
    await form.getByLabel('Name').fill(name)
    await form.getByLabel('Amount a month, PLN').fill('ten')
    await form.getByRole('button', { name: 'Save' }).click()
    await expect(form.getByRole('alert')).toHaveText('Enter an amount, for example 700 or 700.50.')
    await expect(form.getByLabel('Name')).toHaveValue(name)
    await form.getByLabel('Amount a month, PLN').fill('10.50')
    await form.getByRole('button', { name: 'Save' }).click()

    const fee = page.locator(`[data-fee="${name}"]`)
    await expect(fee).toContainText('10.50 PLN a month')
    await fee.getByRole('button', { name: 'Change amount' }).click()
    await fee.getByLabel('New amount, PLN').fill('20')
    await fee.getByRole('button', { name: 'Save' }).click()
    await expect(fee).toContainText('20.00 PLN a month')
    await fee.getByRole('button', { name: 'Switch off' }).click()
    await fee.getByRole('button', { name: 'Save' }).click()
    await expect(fee).toHaveCount(0)
  } finally {
    await db.from('fixed_costs').delete().eq('name', name)
  }
})

test('a one-off cost: added and removed', async ({ page }) => {
  const name = `E2E cost ${Date.now()}`
  try {
    await signIn(page, 'admin')
    await page.goto('/finances')
    await page.getByRole('button', { name: 'Add a one-off cost' }).click()
    const form = page.getByRole('form', { name: 'New one-off cost' })
    await form.getByLabel('Name').fill(name)
    await form.getByLabel('Amount, PLN').fill('4000')
    await form.getByRole('button', { name: 'Save' }).click()
    const cost = page.locator(`[data-one-off="${name}"]`)
    await expect(cost).toContainText('4000.00 PLN')
    page.once('dialog', dialog => dialog.accept())
    await cost.getByRole('button', { name: 'Remove' }).click()
    await expect(cost).toHaveCount(0)
  } finally {
    await db.from('manual_cost_entries').delete().eq('name', name)
  }
})

test('a refund: marked and taken back by the owner; staff see it and cannot touch it', async ({ page }) => {
  const { ids: [id], remove } = await createTestInquiries([{ row: {
    status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-11-10T10:00:00Z',
    deposit_amount_cents: 50000, deposit_currency: 'EUR', deposit_eur_rate: 1, deposit_eur_rate_at: '2026-11-08T10:00:00Z',
  } }])
  const refunds = page.locator('[data-section=refunds]')
  try {
    await signIn(page, 'admin')
    await page.goto(`/inquiries/${id}`)
    await refunds.getByRole('button', { name: 'Mark a refund' }).click()
    await expect(refunds.getByLabel('Amount, EUR')).toHaveValue('500')
    await refunds.getByLabel('Amount, EUR').fill('500.01')
    await refunds.getByRole('button', { name: 'Save' }).click()
    await expect(refunds.getByRole('alert')).toContainText(/\w/)
    await refunds.getByLabel('Amount, EUR').fill('120')
    await refunds.getByLabel('Date').fill('2026-11-12')
    await refunds.getByRole('button', { name: 'Save' }).click()
    await expect(refunds).toContainText('Refund 120.00 EUR · 12 Nov')

    await signIn(page, 'staff')
    await page.goto(`/inquiries/${id}`)
    await expect(refunds).toContainText('Refund 120.00 EUR · 12 Nov')
    await expect(refunds.getByRole('button')).toHaveCount(0)
    for (const path of ['/week', '/finances', '/ads']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { name: 'No access' })).toBeVisible()
    }

    await signIn(page, 'admin')
    await page.goto(`/inquiries/${id}`)
    await refunds.getByRole('button', { name: 'Take back' }).click()
    await expect(refunds).not.toContainText('120.00 EUR')
    await expect(refunds.getByRole('button', { name: 'Mark a refund' })).toBeVisible()
  } finally {
    await remove()
  }
})

test('goals and a campaign: saved from the screen, and shown after a reload', async ({ page }) => {
  const campaign = `E2E campaign ${Date.now()}`
  const year = new Date().getFullYear()
  const { data: before } = await db.from('yearly_goals').select('*').eq('year', year).maybeSingle()
  await db.from('ad_campaigns').insert({ date: '2026-11-10', campaign_name: campaign, platform: 'google_ads', spend: 5, clicks: 0, impressions: 0, avg_cpc: 0 })
  try {
    await signIn(page, 'admin')
    // The form stands at the end of the screen: the button brings it into view, ready to type in.
    await page.goto('/week')
    await page.getByRole('link', { name: 'Edit goals' }).click()
    await expect(page.getByLabel(/^Earned in/)).toBeFocused()
    await expect(page.getByLabel('Bookings in a month')).toBeInViewport()
    await page.getByLabel('Bookings in a month').fill('9')
    await page.getByRole('button', { name: 'Save' }).click()
    await page.waitForURL('**/week')
    await expect(page.locator('[data-goal^=Bookings]')).toContainText('/ 9')

    await page.goto('/ads?period=all_time')
    await page.getByLabel(`Country of ${campaign}`).selectOption('Sweden')
    await expect(page.getByLabel(`Country of ${campaign}`)).toBeEnabled()
    await page.reload()
    await expect(page.getByLabel(`Country of ${campaign}`)).toHaveValue('Sweden')
  } finally {
    await db.from('ad_campaign_countries').delete().eq('campaign_name', campaign)
    await db.from('ad_campaigns').delete().eq('campaign_name', campaign)
    if (before == null) await db.from('yearly_goals').delete().eq('year', year)
    else await db.from('yearly_goals').upsert(before)
  }
})
