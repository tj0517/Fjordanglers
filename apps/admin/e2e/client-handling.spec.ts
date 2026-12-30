/**
 * Handling a client on the card (FA-A.38): writing without AI, new trip dates, the message after the trip,
 * problems on a trip, deleting. A real browser, the real panel and site, the local database; every provider
 * is a local stand-in (playwright.config.ts): nothing leaves the machine.
 */
import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { addDays } from '@fa/core/inquiries/care'
import { assignGuide, setGuideAmount } from '@fa/core/inquiries/client-ready-write'
import { warsawToday } from '@fa/core/inquiries/dates'
import { addTestDevices, showToGuide } from '@fa/core/testing/guide-offer'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { createRoleTestUser } from '@fa/db/testing/role-user'

const db = createServiceClient()
const OWNER = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01'
const PAID = { status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z' }
const TODAY = warsawToday()
const TRUSTPILOT = 'https://www.trustpilot.com/review/fjordanglers.com'

let cleanUp: (() => PromiseLike<unknown>)[] = []
test.afterEach(async () => { for (const remove of cleanUp) await remove(); cleanUp = [] })

async function signIn(page: Page, who: 'staff' | 'admin') {
  await page.goto('/login')
  await page.getByLabel('Email address').fill(`${who}@seed.test`)
  await page.getByLabel('Password').fill(`seed-${who}-password-2026`)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/today')
}
async function make(row: Record<string, unknown> = {}) {
  const name = `Ann ${randomUUID().slice(0, 8)}`
  const { ids: [id], remove } = await createTestInquiries([{ row: { angler_name: name, angler_phone: '+1 415 555 0177', message: 'Two of us?', ...row } }])
  cleanUp.push(remove)
  return { id, name }
}
async function trip(start: number, end: number, row: Record<string, unknown> = {}) {
  const made = await make({ ...PAID, ...row })
  const { error } = await db.rpc('care_confirm_dates', { p_inquiry_id: made.id, p_actor: OWNER, p_start: addDays(TODAY, start), p_end: addDays(TODAY, end) })
  if (error != null) throw new Error(error.message)
  return made
}
async function sent(id: string) {
  const { data, error } = await db.from('messages').select('id, channel, body, status, drafted_by').eq('inquiry_id', id).eq('direction', 'outbound')
  if (error != null) throw new Error(error.message)
  return data
}
const types = async (id: string) => ((await db.from('inquiry_events').select('type').eq('inquiry_id', id)).data ?? []).map(e => e.type)
const reply = (page: Page) => page.getByRole('region', { name: 'Reply' })
const box = (page: Page) => reply(page).getByRole('textbox', { name: 'Message' })
const thread = (page: Page) => page.getByRole('region', { name: 'Conversation' })

test('typed by hand: by e-mail and by SMS without "Generate draft"; two quick clicks send one message', async ({ page }) => {
  const { id } = await make()
  await signIn(page, 'staff')
  await page.goto(`/inquiries/${id}`)
  await box(page).fill('Hi Ann, March is free.')
  await reply(page).getByRole('button', { name: 'Send' }).dblclick()
  await expect(thread(page)).toContainText('Hi Ann, March is free.')
  await expect(box(page)).toHaveValue('')

  await reply(page).getByRole('radio', { name: 'SMS (USA/Canada only)' }).check()
  await box(page).fill('Hi Ann, did my mail arrive?')
  await reply(page).getByRole('button', { name: 'Send' }).dblclick()
  await expect(thread(page)).toContainText('did my mail arrive?')

  const messages = await sent(id)
  expect(messages.map(m => `${m.channel}:${m.status}:${m.body}`).sort()).toEqual(['email:sent:Hi Ann, March is free.', 'sms:sent:Hi Ann, did my mail arrive?'])
  expect(messages.map(m => m.drafted_by)).toEqual(['admin', 'admin'])
  expect((await types(id)).filter(t => t === 'message.sent')).toHaveLength(2)
})

test('SMS from my phone (FA-A.46): saved once as sent by hand, Messages opened with the text; a failed save opens nothing', async ({ page }) => {
  const { id } = await make({ angler_phone: '+48 601 234 567' })
  await signIn(page, 'staff')
  await page.goto(`/inquiries/${id}`)
  // Twilio would not take this number; the phone does.
  await expect(reply(page).getByRole('radio', { name: 'SMS (USA/Canada only)' })).toBeDisabled()
  const twilioOnly = reply(page).getByText('SMS goes only to numbers saved with +1')
  await expect(twilioOnly).toBeVisible()
  await reply(page).getByRole('radio', { name: 'SMS from my phone' }).check()
  await expect(twilioOnly).toHaveCount(0)
  // Nothing here answers `sms:`; the browser still says which address the page asked for.
  const opened: string[] = []
  const browser = await page.context().newCDPSession(page)
  await browser.send('Page.enable')
  browser.on('Page.frameRequestedNavigation', ({ url }) => { if (url.startsWith('sms:')) opened.push(url) })
  const text = 'Hi Ann & Bob,\n10–12 Feb is free: 50% now?'
  const send = reply(page).getByRole('button', { name: 'Save and open Messages' })

  await box(page).fill(text)
  await page.route(`**/inquiries/${id}`, route => (route.request().method() === 'POST' ? route.abort() : route.continue()))
  await send.click()
  await expect(reply(page).getByRole('alert')).toContainText('Click again: it is saved only once.')
  await expect(box(page)).toHaveValue(text)
  await expect(reply(page).getByRole('link', { name: 'Open Messages again' })).toHaveCount(0)
  expect(await sent(id)).toEqual([])
  expect(opened).toEqual([])
  await page.unroute(`**/inquiries/${id}`)

  await send.dblclick()
  await expect(reply(page).getByRole('link', { name: 'Open Messages again' })).toHaveAttribute('href', `sms:+48601234567&body=${encodeURIComponent(text)}`)
  await expect.poll(() => opened).toEqual([`sms:+48601234567&body=${encodeURIComponent(text)}`])
  await expect(box(page)).toHaveValue('')
  await expect(thread(page)).toContainText('10–12 Feb is free: 50% now?')
  expect((await sent(id)).map(m => `${m.channel}:${m.status}:${m.body}`)).toEqual([`sms:sent:${text}`])
  await page.goto(`/inquiries/${id}?tab=history`)
  await expect(page.getByRole('table', { name: 'History' })).toContainText('Message sent by hand from a phone')
})

test('"Generate draft" asks before it replaces typed text; "Keep my text" keeps it', async ({ page }) => {
  const { id } = await make()
  await signIn(page, 'staff')
  await page.goto(`/inquiries/${id}`)
  await box(page).fill('My own words')
  await reply(page).getByRole('button', { name: 'Generate draft' }).click()
  const question = page.getByRole('alertdialog', { name: 'Replace your text?' })
  await question.getByRole('button', { name: 'Keep my text' }).click()
  await expect(question).toHaveCount(0)
  await expect(box(page)).toHaveValue('My own words')
  await reply(page).getByRole('button', { name: 'Generate draft' }).click()
  await question.getByRole('button', { name: 'Replace it' }).click()
  await expect(box(page)).not.toHaveValue('My own words')
  await expect(box(page)).not.toHaveValue('')
  expect((await sent(id)).filter(m => m.status !== 'draft')).toEqual([])
})

test('"Change dates": old and new in the history, "Opieka" counts from the new ones, ticked contacts stay', async ({ page }) => {
  const { id, name } = await trip(5, 8)
  await db.rpc('care_mark_done', { p_inquiry_id: id, p_actor: OWNER, p_contact: 'before_30' })
  await signIn(page, 'staff')
  await page.goto('/care')
  const due = page.locator('li, tr, article').filter({ hasText: name }).filter({ hasText: '7 dni przed' })
  await expect(due.first()).toBeVisible()

  await page.goto(`/inquiries/${id}?tab=offer`)
  await page.getByRole('button', { name: 'Change dates' }).click()
  const form = page.getByRole('form', { name: 'Change dates' })
  await expect(form.getByLabel('First day')).toHaveValue(addDays(TODAY, 5))
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
  await form.getByLabel('First day').fill(addDays(TODAY, 60))
  await form.getByLabel('Last day').fill(addDays(TODAY, 63))
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form).toHaveCount(0)
  expect((await db.from('inquiry_care').select('trip_start, trip_end, before_30_at').eq('inquiry_id', id).single()).data)
    .toEqual({ trip_start: addDays(TODAY, 60), trip_end: addDays(TODAY, 63), before_30_at: expect.any(String) })

  await page.goto(`/inquiries/${id}?tab=history`)
  await expect(page.getByText(/Trip dates changed: .+ → .+/)).toBeVisible()
  await page.goto('/care')
  await expect(due).toHaveCount(0)
})

test('after new dates the panel asks: "Notify" sends one notification, "Not now" none; the reason stands in place of "Notify"', async ({ page }) => {
  const account = await createRoleTestUser('guide')
  const guideId = randomUUID()
  cleanUp.push(() => db.from('guides').delete().eq('id', guideId), () => account.remove())
  await db.from('guides').insert({ id: guideId, full_name: 'Kari Guide', country: 'Norway', slug: `e2e-${guideId}`, terms_accepted_at: new Date().toISOString() }).throwOnError()
  const { id } = await make(PAID)
  await showToGuide(db, id, { guideId, dates: { start: addDays(TODAY, 20), end: addDays(TODAY, 23) }, actor: { kind: 'admin', id: OWNER } })
  const notices = async () => (await types(id)).filter(t => t === 'guide.dates_push_sent').length
  const question = page.getByRole('group', { name: 'Notify the guide about the new dates?' })
  const notify = question.getByRole('button', { name: 'Notify' })
  const notNow = question.getByRole('button', { name: 'Not now' })
  async function changeTo(day: number) {
    await page.getByRole('button', { name: 'Change dates' }).click()
    const form = page.getByRole('form', { name: 'Change dates' })
    await form.getByLabel('First day').fill(addDays(TODAY, day))
    await form.getByLabel('Last day').fill(addDays(TODAY, day + 3))
    await form.getByRole('button', { name: 'Save' }).click()
    await expect(question).toBeVisible()
  }
  await signIn(page, 'staff')
  await page.goto(`/inquiries/${id}?tab=offer`)

  await changeTo(24)
  await expect(question).toContainText('Kari Guide has no account')
  await expect(notify).toHaveCount(0)
  await notNow.click()
  await db.from('guides').update({ user_id: account.id }).eq('id', guideId).throwOnError()
  await changeTo(28)
  await expect(question).toContainText('Kari Guide has notifications off')
  await expect(notify).toHaveCount(0)
  await notNow.click()

  await addTestDevices(db, account.id, [''])
  await changeTo(32)
  await notNow.click()
  await expect(question).toHaveCount(0)
  expect(await notices()).toBe(0)

  await changeTo(36)
  await notify.dblclick()
  await expect(question).toHaveCount(0)
  expect(await notices()).toBe(1)
  await page.goto(`/inquiries/${id}?tab=history`)
  await expect(page.getByText('Guide notified about the new dates')).toHaveCount(1)
  await expect(page.getByText(/Trip dates changed: .+ → .+/)).toHaveCount(4)

  // No device is reached: the question stays, with the error, to try again.
  await db.from('guide_push_subscriptions').delete().eq('user_id', account.id).throwOnError()
  await addTestDevices(db, account.id, ['-fails'])
  await page.goto(`/inquiries/${id}?tab=offer`)
  await changeTo(40)
  await notify.click()
  await expect(question).toContainText('The notification didn\'t go out. Try again.')
  await expect(notify).toBeEnabled()
  expect(await notices()).toBe(1)
})

test('the message after the trip: opens ready, goes only on "Send", then the contact is ticked and the card says so', async ({ page }) => {
  const { id, name } = await trip(-6, -2)
  await signIn(page, 'staff')
  await page.goto('/care')
  await page.locator(`a[href*="${id}"][href*="after-trip"]`).first().click()
  await expect(box(page)).toHaveValue(new RegExp(`Hi ${name.split(' ')[0]},[\\s\\S]*${TRUSTPILOT}`))
  expect(await sent(id)).toEqual([])
  expect(await types(id)).toEqual(['trip.dates_confirmed'])
  await expect(page.getByText('Review link sent')).toHaveCount(0)

  // Sending fails: neither the tick nor the note.
  const { data: before } = await db.from('inquiries').select('angler_email').eq('id', id).single()
  await db.from('inquiries').update({ angler_email: '' }).eq('id', id)
  await reply(page).getByRole('button', { name: 'Send' }).click()
  await expect(reply(page).getByRole('alert')).toBeVisible()
  expect(await types(id)).toEqual(['trip.dates_confirmed'])
  await expect(page.getByText('Review link sent')).toHaveCount(0)

  await db.from('inquiries').update({ angler_email: before!.angler_email }).eq('id', id)
  await page.goto(`/inquiries/${id}?message=after-trip`)
  await box(page).fill(`${await box(page).inputValue()}\n\nSee you next year!`)
  await reply(page).getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText(/Review link sent/).first()).toBeVisible()
  expect((await sent(id)).map(m => m.status)).toEqual(['sent'])
  expect((await types(id)).sort()).toEqual(['message.sent', 'review.link_sent', 'trip.care_contact_done', 'trip.dates_confirmed'])
  await page.goto('/care')
  await expect(page.locator(`a[href*="${id}"][href*="after-trip"]`)).toHaveCount(0)
})

test('a link to our own review form sent before still opens', async ({ page }) => {
  const { id } = await make(PAID)
  const token = randomUUID().replaceAll('-', '')
  const { error } = await db.from('reviews').insert({ inquiry_id: id, token })
  if (error != null) throw new Error(error.message)
  cleanUp.unshift(() => db.from('reviews').delete().eq('token', token))
  const response = await page.goto(`${process.env.E2E_SITE_URL}/reviews/${token}`)
  expect(response?.status()).toBe(200)
  await expect(page.getByRole('button', { name: /submit|send/i })).toBeVisible()
})

test('a problem added on the client\'s card stands on the guide\'s card; the guide\'s own app has nothing of it', async ({ page, browser }) => {
  const account = await createRoleTestUser('guide')
  const guideId = randomUUID()
  cleanUp.push(() => db.from('guides').delete().eq('id', guideId), () => account.remove())
  await db.from('guides').insert({ id: guideId, user_id: account.id, full_name: 'Kari Guide', country: 'Norway', slug: `e2e-${guideId}`, terms_accepted_at: new Date().toISOString() })
  const { id, name } = await trip(-1, 3)
  const actor = { kind: 'admin' as const, id: OWNER }
  const assignmentNo = async () => (await db.from('inquiries').select('guide_assignment_no').eq('id', id).single()).data?.guide_assignment_no ?? -1
  await assignGuide(db, id, { guideId, assignmentNo: await assignmentNo(), actor })
  await setGuideAmount(db, id, { form: { amount: '2000', currency: 'EUR', lines: [{ name: 'Guiding', amount: '2000' }] }, assignmentNo: await assignmentNo(), actor })
  await signIn(page, 'staff')
  await page.goto(`/inquiries/${id}?tab=offer`)
  const problems = page.getByRole('region', { name: 'Problems on this trip' })
  await problems.getByRole('button', { name: 'Add problem' }).click()
  await problems.getByRole('textbox', { name: 'What happened' }).fill('The boat engine broke on day two')
  await problems.getByRole('button', { name: 'Save' }).click()
  await expect(problems.locator('[data-problem="open"]')).toContainText('The boat engine broke on day two')

  await page.goto(`/guides/${guideId}`)
  const atGuide = page.getByRole('region', { name: 'Problems on trips' })
  await expect(atGuide.locator('[data-problem="open"]')).toContainText('The boat engine broke on day two')
  await atGuide.getByRole('link', { name }).click()

  await problems.getByRole('button', { name: 'Resolved' }).click()
  await problems.getByRole('textbox', { name: 'How it ended' }).fill('A second boat came the same day')
  await problems.getByRole('form', { name: 'How it ended' }).getByRole('button', { name: 'Resolved' }).click()
  await expect(problems.locator('[data-problem="resolved"]')).toContainText('A second boat came the same day')
  await page.goto(`/guides/${guideId}`)
  await expect(atGuide.locator('[data-problem="resolved"]')).toContainText('A second boat came the same day')

  // The guide's own app: this client is there, the problem is not, on the page nor in what the server sends.
  const own = await browser.newContext()
  const app = await own.newPage()
  const site = process.env.E2E_SITE_URL!
  await app.goto(`${site}/login`)
  await app.locator('input[type="email"]').fill(account.email)
  await app.locator('input[type="password"]').fill(account.password)
  await app.locator('button[type="submit"]').click()
  await app.waitForURL('**/dashboard/trips')
  for (const path of ['/dashboard/trips', '/dashboard/clients', `/dashboard/clients/${id}`]) {
    for (const headers of [{}, { RSC: '1' }] as Record<string, string>[]) {
      const text = await (await app.request.get(`${site}${path}`, { headers })).text()
      if (path.includes('clients')) expect(text).toContain(name)
      expect(text).not.toMatch(/boat engine broke|second boat came|incident/i)
    }
  }
  await own.close()
})

test('the owner deletes: only with the client\'s name, back on the list; staff see no button, a paid one says why', async ({ page, browser }) => {
  const [{ id, name }, paid] = [await make(), await make(PAID)]
  await signIn(page, 'admin')
  await page.goto(`/inquiries/${id}`)
  const section = page.getByRole('region', { name: 'Delete inquiry' })
  await section.getByRole('button', { name: 'Delete inquiry' }).click()
  const gone = section.getByRole('button', { name: 'Delete for good' })
  await expect(gone).toBeDisabled()
  await section.getByLabel(/Type the client’s name/).fill('Somebody else')
  await expect(gone).toBeDisabled()
  await section.getByLabel(/Type the client’s name/).fill(name)

  const other = await browser.newContext()
  const staff = await other.newPage()
  await signIn(staff, 'staff')
  await staff.goto(`${new URL(page.url()).origin}/inquiries/${id}`)
  await expect(staff.getByRole('region', { name: 'Reply' })).toBeVisible()
  await expect(staff.getByRole('region', { name: 'Delete inquiry' })).toHaveCount(0)
  await other.close()

  await gone.click()
  await page.waitForURL(/\/inquiries(\?|$)/)
  expect((await db.from('inquiries').select('id').eq('id', id)).data).toEqual([])
  await page.goto(`/inquiries/${id}`)
  await expect(page.getByText(name)).toHaveCount(0)

  await page.goto(`/inquiries/${paid.id}`)
  await expect(section).toContainText('This inquiry can’t be deleted, because the client has paid.')
  await expect(section.getByRole('button')).toHaveCount(0)
})
