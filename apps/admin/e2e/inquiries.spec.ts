/** The Inquiries list and card as tj and Krzychu open them (FA-A.22, FA-A.23): a real browser, the real app, the local database. */
import { expect, test, type Page } from '@playwright/test'
import { nextStatuses } from '@fa/core/inquiries/state'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'

// One after the other: each of them needs its own new inquiry to be the newest one.
test.describe.configure({ mode: 'default' })

let inquiries: Awaited<ReturnType<typeof createTestInquiries>>
let tag = ''

test.beforeEach(async ({ page }, info) => {
  tag = `E2E ${info.workerIndex}-${Date.now()}`
  const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString()
  inquiries = await createTestInquiries([
    { row: { angler_name: `${tag} Talking`, status: 'qualifying', trip_country: 'Chile' }, messages: [{ who: 'client', at: minutesAgo(0), body: 'We are three now' }] },
    // A minute in the future, so that it stays first whatever the other tests create meanwhile.
    { row: { angler_name: `${tag} New`, status: 'new', message: 'Is February ok?', created_at: minutesAgo(-1) } },
    { row: { angler_name: `${tag} Postponed`, status: 'postponed', postponed_from: 'qualifying', postponed_until: '2027-03-01' } },
    { row: { angler_name: `${tag} Closed`, status: 'lost' } },
  ])
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/inquiries')
})
test.afterEach(async () => { await inquiries.remove() })

test('a new inquiry is first; postponed and closed ones are only in their sections', async ({ page }) => {
  const row = (index: number) => page.locator(`[data-inquiry="${inquiries.ids[index]}"]`)
  const main = page.getByRole('region', { name: 'Open inquiries' })
  await expect(main.locator('[data-inquiry]').first()).toHaveAttribute('data-inquiry', inquiries.ids[1])
  await expect(row(1)).toContainText('Client: “Is February ok?”')
  await expect(main.locator(`[data-inquiry="${inquiries.ids[0]}"]`)).toBeVisible()

  for (const [index, section, text] of [[2, /^Postponed \(/, 'returns 1 Mar 2027'], [3, /^Closed \(/, 'Lost']] as const) {
    await expect(main.locator(`[data-inquiry="${inquiries.ids[index]}"]`)).toHaveCount(0)
    await expect(row(index)).toBeHidden()
    await page.locator('summary').filter({ hasText: section }).click()
    await expect(row(index)).toBeVisible()
    await expect(row(index)).toContainText(text)
  }
})

test('search and filters narrow every section and stay in the address', async ({ page }) => {
  await page.getByLabel('Search by name or e-mail').fill(tag)
  await expect(page.locator('[data-inquiry]')).toHaveCount(4)
  await expect(page.getByText('Postponed (1)')).toBeVisible()
  await expect(page.getByText('Closed (1)')).toBeVisible()

  await page.getByRole('button', { name: 'Waiting for us' }).click()
  await expect(page.locator('[data-inquiry]')).toHaveCount(2)
  await page.getByLabel('Country').selectOption('Chile')
  await expect(page.locator('[data-inquiry]')).toHaveCount(1)
  await expect(page.getByText('Closed (0)')).toBeVisible()

  await page.reload()
  await expect(page.locator('[data-inquiry]')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Waiting for us' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('Phase').selectOption('Lost')
  await expect(page.getByText('No inquiries')).toBeVisible()
})

test.describe('the card', () => {
  const STAFF_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
  const row = (page: Page, index: number) => page.locator(`[data-inquiry="${inquiries.ids[index]}"]`)
  const dot = (page: Page, index: number) => row(page, index).getByRole('img', { name: 'Unread' })

  test('a row opens the card, and both ways back keep the filters', async ({ page }) => {
    await page.getByLabel('Search by name or e-mail').fill(tag)
    await page.getByRole('button', { name: 'Waiting for us' }).click()
    await row(page, 0).click()
    await expect(page.getByRole('heading', { name: `${tag} Talking` })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Conversation' })).toContainText('We are three now')

    for (const back of [() => page.getByRole('link', { name: '← Inquiries' }).click(), () => page.goBack()]) {
      await back()
      // The development server may still be compiling for the other tests.
      await expect(page.getByLabel('Search by name or e-mail')).toHaveValue(tag, { timeout: 30_000 })
      await expect(page.getByRole('button', { name: 'Waiting for us' })).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('[data-inquiry]')).toHaveCount(2)
      await row(page, 0).click()
      await expect(page.getByRole('heading', { name: `${tag} Talking` })).toBeVisible()
    }
  })

  test('a phase changed by hand: exactly the allowed moves, and status.changed with the person', async ({ page }) => {
    await row(page, 0).click()
    const phase = page.getByLabel('Phase:')
    await expect(phase).toHaveValue('qualifying')
    const offered = await phase.locator('option').evaluateAll(options => options.map(o => (o as HTMLOptionElement).value))
    expect(offered).toEqual(['qualifying', ...nextStatuses('qualifying')])

    await phase.selectOption('waiting_guide')
    await expect(phase).toHaveValue('waiting_guide')
    await expect(phase).toBeEnabled()
    await expect.poll(async () => (await createServiceClient().from('inquiry_events')
      .select('type, actor_kind, actor_id, from_status, to_status').eq('inquiry_id', inquiries.ids[0])).data,
    ).toEqual([{ type: 'status.changed', actor_kind: 'admin', actor_id: STAFF_ID, from_status: 'qualifying', to_status: 'waiting_guide' }])
    await page.locator('summary').filter({ hasText: 'History' }).click()
    await expect(page.getByRole('list', { name: 'History' })).toContainText('Phase: Collecting info →')

    await phase.selectOption('lost')
    const form = page.getByRole('form', { name: 'Lost' })
    await form.getByRole('button', { name: 'Save' }).click() // the reason is missing, so nothing is sent
    await expect(form).toBeVisible()
    await form.getByLabel('Reason').selectOption({ index: 1 })
    await form.getByRole('button', { name: 'Save' }).click()
    await expect(phase).toHaveValue('lost')
    await expect(form).toBeHidden()
  })

  test('the dot goes out when the card is opened; what arrives while it is open stays unread', async ({ page }) => {
    const unread = page.getByRole('button', { name: 'Unread' })
    await page.getByLabel('Search by name or e-mail').fill(tag)
    // "New" is dated a minute ahead and "Talking" was written to just now; hovering a link opens nothing.
    await expect(dot(page, 0)).toBeVisible()
    await row(page, 0).hover()
    await unread.click()
    await expect(row(page, 0)).toBeVisible()

    await row(page, 0).click()
    await expect(page.getByRole('region', { name: 'Conversation' })).toContainText('We are three now')
    await expect.poll(async () => (await marks(inquiries.ids[0])).length).toBe(1)
    await createServiceClient().from('messages').insert({
      inquiry_id: inquiries.ids[1], channel: 'email', direction: 'inbound', counterpart: 'angler', status: 'received', body: 'Later',
    })
    await page.getByRole('link', { name: '← Inquiries' }).click()
    await expect(unread).toHaveAttribute('aria-pressed', 'true')
    await expect(row(page, 0)).toHaveCount(0)
    await expect(dot(page, 1)).toBeVisible()

    // Now one that arrives on the very card that is open.
    await unread.click()
    await row(page, 0).click()
    await expect(page.getByRole('region', { name: 'Conversation' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    await createServiceClient().from('messages').insert({
      inquiry_id: inquiries.ids[0], channel: 'email', direction: 'inbound', counterpart: 'angler', status: 'received', body: 'While open',
    })
    await page.goto(`/inquiries?q=${encodeURIComponent(tag)}`)
    await expect(dot(page, 0)).toBeVisible()
  })

  test('a postponed inquiry: the date is changed in place', async ({ page }) => {
    await page.goto(`/inquiries/${inquiries.ids[2]}`)
    await page.getByRole('button', { name: 'Change' }).click()
    await page.getByLabel('Return date').fill('2027-04-01')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('returns 1 Apr 2027')).toBeVisible()
    await expect(page.getByLabel('Phase:')).toHaveValue('postponed')
  })

  test('an unknown inquiry is "not found"', async ({ page }) => {
    const response = await page.goto('/inquiries/a2300000-0000-4000-8000-00000000dead')
    expect(response?.status()).toBe(404)
  })
})

const marks = async (id: string) => (await createServiceClient().from('inquiry_read_marks').select('user_id').eq('inquiry_id', id)).data ?? []
