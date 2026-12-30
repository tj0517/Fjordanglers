/** The Inquiries list and card as tj and Krzychu open them (FA-A.22, FA-A.23): a real browser, the real app, the local database. */
import { expect, test, type Page } from '@playwright/test'
import { nextStatuses } from '@fa/core/inquiries/state'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createTestGuide } from '@fa/db/testing/guide-facts'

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
  await page.waitForURL('**/today')
  await page.goto('/inquiries')
})
test.afterEach(async () => { await inquiries.remove() })

/** A tab of the list or of the card (FA-A.32). */
const tab = (page: Page, key: string) => page.locator(`[data-tab="${key}"]`)

test('a new inquiry is first; postponed and closed ones are only in their tabs', async ({ page }) => {
  const row = (index: number) => page.locator(`[data-inquiry="${inquiries.ids[index]}"]`)
  await expect(page.locator('[data-inquiry]').first()).toHaveAttribute('data-inquiry', inquiries.ids[1])
  await expect(row(1)).toContainText('Client: “Is February ok?”')
  await tab(page, 'active').click()
  await expect(row(0)).toBeVisible()

  for (const [index, key, text] of [[2, 'postponed', 'returns 1 Mar 2027'], [3, 'closed', 'Lost']] as const) {
    await expect(row(index)).toHaveCount(0)
    await tab(page, key).click()
    await expect(row(index)).toBeVisible()
    await expect(row(index)).toContainText(text)
    await tab(page, 'active').click()
  }
})

test('search and filters narrow every tab and stay in the address', async ({ page }) => {
  await page.getByLabel('Search by name or e-mail').fill(tag)
  await expect(tab(page, 'active')).toHaveText('Active2')
  await expect(tab(page, 'postponed')).toHaveText('Postponed1')
  await expect(tab(page, 'closed')).toHaveText('Closed1')

  await tab(page, 'waiting').click()
  await expect(page.locator('[data-inquiry]')).toHaveCount(2)
  await page.getByLabel('Country').selectOption('Chile')
  await expect(page.locator('[data-inquiry]')).toHaveCount(1)
  await expect(tab(page, 'closed')).toHaveText('Closed0')

  await page.reload()
  await expect(page.locator('[data-inquiry]')).toHaveCount(1)
  await expect(tab(page, 'waiting')).toHaveAttribute('aria-current', 'page')
  await page.getByLabel('Phase').selectOption('Lost')
  await expect(page.getByText('No inquiries')).toBeVisible()
})

test('the calendar (FA-A.46): each requested date, filters, the day, to the card and back', async ({ page }) => {
  const made = await createTestInquiries([
    { row: { angler_name: `${tag} Dates`, status: 'waiting_guide', trip_country: 'Chile', party_size: 3, requested_dates: ['2031-03-10', '2031-03-12', '2031-04-02'] } },
    { row: { angler_name: `${tag} Other`, status: 'lost', requested_dates: ['2031-03-12'] } },
  ])
  try {
    const day = (date: string) => page.locator(`[data-date="${date}"]`)
    const dots = (date: string) => day(date).locator('[data-dot]')
    const rows = page.getByRole('region', { name: 'Inquiries of the day' }).locator('[data-inquiry]')
    await page.goto(`/inquiries?q=${encodeURIComponent(tag)}`)
    await tab(page, 'calendar').click()
    // From this month to March 2031 with the arrows would be long: the day is in the address.
    await page.goto(`/inquiries?tab=calendar&q=${encodeURIComponent(tag)}&day=2031-03-01`)
    await expect(page.getByRole('heading', { name: 'March 2031', exact: true })).toBeVisible()
    await expect(dots('2031-03-10')).toHaveCount(1)
    await expect(dots('2031-03-12')).toHaveCount(2)
    await page.getByRole('button', { name: 'Next month' }).click()
    await expect(dots('2031-04-02')).toHaveCount(1)
    await page.getByRole('button', { name: 'Previous month' }).click()

    await day('2031-03-10').click()
    await expect(rows).toHaveCount(1)
    for (const text of [`${tag} Dates`, 'Waiting guide', '3 anglers', '10 Mar 2031', '12 Mar 2031', '2 Apr 2031']) await expect(rows).toContainText(text)
    await expect(day('2031-03-12')).toHaveAttribute('data-state', 'also')

    await page.getByLabel('Phase').selectOption('Lost')
    await expect(dots('2031-03-10')).toHaveCount(0)
    await expect(dots('2031-03-12')).toHaveCount(1)
    await page.getByLabel('Phase').selectOption('')
    await page.getByLabel('Country').selectOption('Chile')
    await expect(dots('2031-03-12')).toHaveCount(1)

    for (const back of [() => page.goBack(), () => page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Inquiries' }).click()]) {
      await rows.first().getByRole('link').click()
      await page.waitForURL(`**/inquiries/${made.ids[0]}?**`)
      await expect(page.getByRole('heading', { name: `${tag} Dates` })).toBeVisible()
      await back()
      await expect(tab(page, 'calendar')).toHaveAttribute('aria-current', 'page')
      await expect(day('2031-03-10')).toHaveAttribute('data-state', 'open')
      await expect(page.getByLabel('Country')).toHaveValue('Chile')
    }

    await page.setViewportSize({ width: 390, height: 844 })
    await day('2031-03-12').click()
    await expect(rows).toHaveCount(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  } finally {
    await made.remove()
  }
})

test.describe('the card', () => {
  const STAFF_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
  const row = (page: Page, index: number) => page.locator(`[data-inquiry="${inquiries.ids[index]}"]`)
  const dot = (page: Page, index: number) => row(page, index).getByRole('img', { name: 'Unread' })

  test('a row opens the card, and both ways back keep the filters', async ({ page }) => {
    await page.getByLabel('Search by name or e-mail').fill(tag)
    await tab(page, 'waiting').click()
    await row(page, 0).click()
    await expect(page.getByRole('heading', { name: `${tag} Talking` })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Conversation' })).toContainText('We are three now')

    for (const back of [() => page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Inquiries' }).click(), () => page.goBack()]) {
      await back()
      // The development server may still be compiling for the other tests.
      await expect(page.getByLabel('Search by name or e-mail')).toHaveValue(tag, { timeout: 30_000 })
      await expect(tab(page, 'waiting')).toHaveAttribute('aria-current', 'page')
      await expect(page.locator('[data-inquiry]')).toHaveCount(2)
      await row(page, 0).click()
      await expect(page.getByRole('heading', { name: `${tag} Talking` })).toBeVisible()
    }
  })

  test('a phase changed by hand: exactly the allowed moves, and status.changed with the person', async ({ page }) => {
    await tab(page, 'active').click()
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
    await tab(page, 'history').click()
    await expect(page.getByRole('table', { name: 'History' })).toContainText('Phase: Collecting info →')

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
    await tab(page, 'active').click()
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
    await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Inquiries' }).click()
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
    await page.goto(`/inquiries?tab=active&q=${encodeURIComponent(tag)}`)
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

  test('Ask guide (FA-A.27): a request from the card → one request, Waiting guide, guide.request_sent with the person', async ({ page }, info) => {
    const josh = await createTestGuide(`Josh E2E ${info.workerIndex}-${Date.now()}`)
    const mia = await createTestGuide(`Mia E2E ${info.workerIndex}-${Date.now()}`)
    await createServiceClient().from('guide_unavailable_dates').insert([['2027-02-10', 'manual'], ['2027-02-12', 'manual'], ['2027-03-03', 'calendar']].map(([date, source]) => ({ guide_id: josh.id, date, source }))).throwOnError()
    try {
      const id = inquiries.ids[0]
      await page.goto(`/inquiries/${id}?tab=offer`)
      const ask = page.getByRole('region', { name: 'Ask guide' })
      await ask.getByRole('button', { name: 'Ask guide' }).click()
      await expect(ask).toContainText('No guide asked yet.')
      // By keyboard: part of the name, the arrows, Enter; Escape closes without a choice.
      const picker = ask.getByRole('combobox', { name: 'Guide' })
      await picker.focus()
      await page.keyboard.press('ArrowDown')
      await expect(ask.getByRole('listbox')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(ask.getByRole('listbox')).toBeHidden()
      await page.keyboard.type('no such guide')
      await expect(ask.getByRole('listbox')).toContainText('No guide with this name.')
      await page.keyboard.press('Escape')
      await page.keyboard.type(mia.name.toLowerCase())
      await expect(ask.getByRole('option')).toHaveCount(1)
      await page.keyboard.press('Enter')
      await expect(picker).toHaveValue(mia.name)
      // Mia has nothing: a sentence, not an empty month.
      const miaDays = ask.getByRole('region', { name: `Calendar of ${mia.name}` })
      await expect(miaDays).toContainText('has no connected calendar and no blocked days. It is not known when they are free.')
      await expect(miaDays.locator('[data-month]')).toHaveCount(0)

      await ask.getByRole('button', { name: 'Add date' }).click()
      await ask.getByLabel('Date 1', { exact: true }).fill('2027-02-10')
      await picker.click()
      await page.keyboard.type(josh.name)
      await ask.getByRole('option', { name: josh.name }).click()
      const days = ask.getByRole('region', { name: `Calendar of ${josh.name}` })
      await expect(days.getByRole('heading', { name: 'February 2027' })).toBeVisible()
      await expect(days.locator('[data-date="2027-02-10"]')).toHaveAttribute('data-state', 'conflict')
      await expect(days.locator('[data-date="2027-02-12"]')).toHaveAttribute('data-state', 'blocked')
      await days.getByRole('button', { name: 'Next month' }).click()
      await expect(days.getByRole('heading', { name: 'March 2027' })).toBeVisible()
      await expect(days.locator('[data-date="2027-03-03"]')).toHaveAttribute('data-state', 'calendar')
      // Josh has no WhatsApp number: only the app.
      await expect(ask.getByRole('radio', { name: 'WhatsApp link (from my phone)' })).toBeDisabled()
      await ask.getByRole('button', { name: 'Send' }).click()

      await expect(ask.getByLabel('Request link')).toHaveValue(/\/r\/[A-Za-z0-9_-]{43}$/)
      await expect(page.getByLabel('Phase:')).toHaveValue('waiting_guide')
      // Who was asked and when, in the section and in the header, also after a reload (FA-A.46).
      const trace = new RegExp(`Request sent to ${josh.name} .*\\d\\d:\\d\\d · through the app · waiting`)
      await page.reload()
      await expect(ask.getByRole('list', { name: 'Requests to guides' })).toContainText(trace)
      await expect(page.locator('[data-latest-request]')).toContainText(trace)
      await page.goto(`/inquiries/${id}`)
      await expect(page.locator('[data-latest-request]')).toContainText(trace)
      await page.goto(`/inquiries/${id}?tab=history`)
      await expect(page.getByRole('table', { name: 'History' })).toContainText('Request sent to Josh')

      const db = createServiceClient()
      const { data: requests } = await db.from('guide_requests').select('guide_id, channel, created_by').eq('inquiry_id', id)
      expect(requests).toEqual([{ guide_id: josh.id, channel: 'app', created_by: STAFF_ID }])
      const { data: inquiry } = await db.from('inquiries').select('status, requested_dates').eq('id', id).single()
      expect(inquiry).toEqual({ status: 'waiting_guide', requested_dates: ['2027-02-10'] })
      const { data: events } = await db.from('inquiry_events').select('type, actor_kind, actor_id, to_status')
        .eq('inquiry_id', id).order('created_at').order('id')
      expect(events).toEqual([
        { type: 'inquiry.brief_updated', actor_kind: 'admin', actor_id: STAFF_ID, to_status: null },
        { type: 'guide.request_sent', actor_kind: 'admin', actor_id: STAFF_ID, to_status: null },
        { type: 'status.changed', actor_kind: 'system', actor_id: null, to_status: 'waiting_guide' },
      ])
    } finally {
      // Off the card first: it marks itself read while open. The request holds the guide, so the inquiries go first.
      await page.goto('about:blank')
      await inquiries.remove()
      await josh.remove()
      await mia.remove()
    }
  })

  test('an unknown inquiry is "not found"', async ({ page }) => {
    const response = await page.goto('/inquiries/a2300000-0000-4000-8000-00000000dead')
    expect(response?.status()).toBe(404)
  })
})

const marks = async (id: string) => (await createServiceClient().from('inquiry_read_marks').select('user_id').eq('inquiry_id', id)).data ?? []
