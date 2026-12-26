/**
 * Ordering an offer (FA-A.42): asked for on the card with fields read from the conversation, prepared by
 * the other person, sent with a reply. A real browser, the real panel, site, database and storage; the AI
 * is the site's local fake and Resend is RESEND_DEV_FAKE: nothing leaves the machine.
 */
import { expect, test, type Browser, type Page } from '@playwright/test'
import { offerCardPath } from '@fa/core/offers/request-text'
import { pdfFile } from '@fa/core/testing/office-files'
import { createServiceClient } from '@fa/db/server'
import { MESSAGE_ATTACHMENTS_BUCKET, storedAttachmentsOf } from '@fa/db/shared/message-attachments'
import { createTestInquiries, type TestInquiry } from '@fa/db/testing/inquiries'

const PDF = { name: 'Example_Iceland_Offer.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdfFile('first')) }
const FORM = 'Wants: A week of trout and salmon, lodge near the river\nDates: 10–16 Jul 2027\nAnglers: 2\nOffer by 2027-01-10: could you send it before the 11th?\ncould you send it before the 11th?'

const db = createServiceClient()
const made: Awaited<ReturnType<typeof createTestInquiries>>[] = []
/** Inquiry of the test running in this worker, with its unique client. */
async function client(message = FORM, row: NonNullable<TestInquiry['row']> = {}) {
  const name = `E2E Today ${Date.now()}-${Math.floor(Math.random() * 1e6)}`
  const inquiries = await createTestInquiries([{ row: { angler_name: name, trip_country: 'Iceland', message, ...row } }])
  made.push(inquiries)
  return { id: inquiries.ids[0], name }
}
test.afterEach(async () => {
  for (const inquiries of made.splice(0)) {
    const { data: files } = await db.from('client_offer_files').select('path').in('inquiry_id', inquiries.ids)
    const { data: messages } = await db.from('messages').select('media').in('inquiry_id', inquiries.ids)
    const sent = (messages ?? []).flatMap(m => storedAttachmentsOf(m.media).map(f => f.path))
    if (files?.length) await db.storage.from('client-offers').remove(files.map(f => f.path))
    if (sent.length > 0) await db.storage.from(MESSAGE_ATTACHMENTS_BUCKET).remove(sent)
    await inquiries.remove()
  }
})

async function submitLogin(page: Page, who: 'admin' | 'staff') {
  await page.getByLabel('Email address').fill(`${who}@seed.test`)
  await page.getByLabel('Password').fill(`seed-${who}-password-2026`)
  await page.getByRole('button', { name: 'Sign in' }).click()
}
/** A browser of its own for each person, signed in: it lands on "Today". */
async function person(browser: Browser, who: 'admin' | 'staff') {
  const page = await (await browser.newContext()).newPage()
  await page.goto('/login')
  await submitLogin(page, who)
  await page.waitForURL('**/today')
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
  return page
}
const request = (page: Page) => page.getByRole('region', { name: 'Ask for an offer' })
const row = (page: Page, list: string, id: string) => page.getByRole('region', { name: list }).locator(`[data-inquiry="${id}"]`)
const orders = async (id: string) => (await db.from('offer_requests').select('state, email_state').eq('inquiry_id', id)).data!
const events = async (id: string) => (await db.from('inquiry_events').select('type').eq('inquiry_id', id).like('type', 'offer.request%')).data!.map(e => e.type).sort()
/** The number beside "Today" in the menu and the numbers of the lists on the screen are the same. */
async function menuCountsTheLists(page: Page) {
  await expect.poll(async () => {
    const heads = await page.getByRole('main').getByRole('heading', { level: 2 }).allTextContents()
    const listed = heads.reduce((sum, h) => sum + Number(/\((\d+)\)$/.exec(h)?.[1] ?? 0), 0)
    const link = await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: /^Today/ }).textContent()
    return Number(/\d+$/.exec(link ?? '')?.[0] ?? 0) === listed
  }).toBe(true)
}

test('the whole way on two accounts: asked → prepared → ready → sent with the offer → on neither list', async ({ browser }) => {
  const { id, name } = await client()
  const [admin, staff] = await Promise.all([person(browser, 'admin'), person(browser, 'staff')])
  await admin.goto(offerCardPath(id))
  await request(admin).getByRole('button', { name: 'Ask for an offer' }).click()
  await expect(request(admin)).toContainText('filled in from the conversation')
  await expect(request(admin).getByLabel('What the client wants')).toHaveValue('A week of trout and salmon, lodge near the river')
  await expect(request(admin).getByLabel('Dates')).toHaveValue('10–16 Jul 2027')
  await expect(request(admin).getByLabel('Anglers')).toHaveValue('2')
  await expect(request(admin).getByLabel('Budget')).toHaveValue('')
  await expect(request(admin)).toContainText('not in the conversation')
  await expect(request(admin).getByLabel('Deadline')).toHaveValue('2027-01-10')
  await expect(request(admin)).toContainText('client: “could you send it before the 11th?”')
  await request(admin).getByLabel('For').selectOption({ label: 'Stefan Seed (staff)' })
  // Nothing so far is an order.
  expect([await orders(id), await events(id)]).toEqual([[], []])
  await request(admin).getByRole('button', { name: 'Accept and ask' }).dblclick()
  await expect(request(admin)).toContainText(/Asked Stefan · due 10 Jan/)
  await expect(admin.getByRole('checkbox', { name: 'This client has a custom offer' })).toBeChecked()
  expect(await orders(id)).toEqual([{ state: 'asked', email_state: 'sent' }])
  expect(await events(id)).toEqual(['offer.request_emailed', 'offer.requested'])

  await staff.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: /^Today/ }).click()
  await staff.reload()
  const task = row(staff, 'Offers to prepare', id)
  await expect(task).toContainText(`${name} · Iceland · 10–16 Jul 2027 · 2 anglers`)
  await expect(task).toContainText('A week of trout and salmon, lodge near the river. Budget: not known.')
  await expect(task).toContainText('Upload the offer first')
  await expect(task.getByRole('button', { name: 'Offer ready' })).toBeDisabled()
  await menuCountsTheLists(staff)
  await task.getByRole('link', { name: 'Open' }).click()
  await staff.waitForURL(`**${offerCardPath(id)}`)
  await staff.getByLabel('Offer file to upload').setInputFiles(PDF)
  await expect(staff.getByRole('region', { name: 'Client offer' }).getByRole('button', { name: PDF.name })).toBeVisible()
  await staff.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: /^Today/ }).click()
  await task.getByRole('button', { name: 'Offer ready' }).click()
  await expect(task).toHaveCount(0)
  await menuCountsTheLists(staff)

  await admin.goto('/today')
  const toSend = row(admin, 'Ready to send', id)
  await expect(toSend).toContainText(new RegExp(`${name} · Iceland · offer from Stefan, \\d+ \\w+, \\d\\d:\\d\\d`))
  await menuCountsTheLists(admin)
  await toSend.getByRole('link', { name: 'Open' }).click()
  await expect(request(admin)).toContainText('Offer ready · Stefan')
  await admin.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: /Conversation/ }).click()
  const reply = admin.getByRole('region', { name: 'Reply' })
  await reply.getByRole('button', { name: 'Attach offer' }).click()
  await reply.getByRole('button', { name: 'Generate draft' }).click()
  await expect(reply.getByRole('textbox', { name: 'Message' })).not.toHaveValue('')
  await reply.getByRole('button', { name: 'Send' }).click()
  await expect(admin.getByRole('region', { name: 'Conversation' }).getByRole('list', { name: 'Files' })).toContainText(PDF.name)
  await admin.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: /^Today/ }).click()
  await admin.waitForURL('**/today')
  await expect(admin.locator(`[data-inquiry="${id}"]`)).toHaveCount(0)
  await staff.goto('/today')
  await expect(staff.locator(`[data-inquiry="${id}"]`)).toHaveCount(0)
  expect(await orders(id)).toEqual([{ state: 'sent', email_state: 'sent' }])

  await admin.goto(`/inquiries/${id}?tab=history`)
  for (const [event, what] of [
    ['offer.requested', 'Offer asked for · due 10 Jan 2027'], ['offer.request_emailed', 'E-mail about the offer sent'],
    ['offer.request_ready', 'Offer ready to send'], ['offer.request_sent', 'Offer sent to the client'],
  ]) await expect(admin.locator(`[data-event="${event}"]`)).toContainText(what)
  // For changes the offer is asked for again.
  await admin.goto(offerCardPath(id))
  await expect(request(admin).getByRole('button', { name: 'Ask for an offer' })).toBeVisible()
})

test('a client without an e-mail, the number of people not known: the form, the mail and "Today"', async ({ browser }) => {
  const { id, name } = await client('Wants: Pike from a boat', { angler_email: null, angler_instagram: `e2e.${Date.now()}`, party_size: null, trip_country: null })
  const [admin, staff] = await Promise.all([person(browser, 'admin'), person(browser, 'staff')])
  await admin.goto(offerCardPath(id))
  await request(admin).getByRole('button', { name: 'Ask for an offer' }).click()
  await expect(request(admin).getByLabel('What the client wants')).toHaveValue('Pike from a boat')
  await expect(request(admin).getByLabel('Anglers')).toHaveValue('')
  // Dates, anglers, budget and the deadline.
  await expect(request(admin).getByText('not in the conversation')).toHaveCount(4)
  await request(admin).getByLabel('Deadline').fill('2099-01-10')
  await request(admin).getByLabel('For').selectOption({ label: 'Stefan Seed (staff)' })
  await request(admin).getByRole('button', { name: 'Accept and ask' }).click()
  await expect(request(admin)).toContainText('Asked Stefan · due 10 Jan 2099')
  expect(await orders(id)).toEqual([{ state: 'asked', email_state: 'sent' }])
  await staff.goto('/today')
  await expect(row(staff, 'Offers to prepare', id).locator('p').first()).toHaveText(`${name} · due 10 Jan 2099`)
  await expect(row(staff, 'Offers to prepare', id)).toContainText('Pike from a boat. Budget: not known.')
  await admin.goto('/today')
  await expect(row(admin, 'Waiting for an offer', id)).toHaveText(`${name} · Stefan · due 10 Jan 2099`)
})

test('RED: "Cancel" leaves nothing behind; a failed reading leaves the fields to fill in; without a deadline nothing is ordered', async ({ browser }) => {
  const { id } = await client('Reading fails')
  const admin = await person(browser, 'admin')
  await admin.goto(offerCardPath(id))
  await request(admin).getByRole('button', { name: 'Ask for an offer' }).click()
  await expect(request(admin)).toContainText('The conversation could not be read. Fill in the fields yourself.')
  for (const field of ['What the client wants', 'Dates', 'Anglers', 'Budget', 'Deadline']) await expect(request(admin).getByLabel(field)).toHaveValue('')
  await request(admin).getByLabel('What the client wants').fill('Char on a dry fly')
  await request(admin).getByLabel('For').selectOption({ label: 'Stefan Seed (staff)' })
  await request(admin).getByRole('button', { name: 'Accept and ask' }).click()
  await expect(request(admin).getByRole('button', { name: 'Accept and ask' })).toBeEnabled()
  await request(admin).getByRole('button', { name: 'Cancel' }).click()
  await expect(request(admin).getByRole('button', { name: 'Ask for an offer' })).toBeVisible()
  expect([await orders(id), await events(id)]).toEqual([[], []])
  await expect(admin.getByRole('checkbox', { name: 'This client has a custom offer' })).not.toBeChecked()

  await request(admin).getByRole('button', { name: 'Ask for an offer' }).click()
  await expect(request(admin).getByLabel('What the client wants')).toHaveValue('')
  await request(admin).getByLabel('Deadline').fill('2099-01-10')
  await request(admin).getByLabel('For').selectOption({ label: 'Stefan Seed (staff)' })
  await request(admin).getByRole('button', { name: 'Accept and ask' }).click()
  await expect(request(admin)).toContainText('Asked Stefan · due 10 Jan 2099')
})

test('change the deadline, send the e-mail again, the marker stays on, withdraw', async ({ browser }) => {
  const { id } = await client()
  const { data: order } = await db.rpc('offer_request_add', {
    p_inquiry_id: id, p_actor: '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01', p_assignee: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03', p_deadline: '2099-01-10',
  })
  await db.rpc('offer_request_email_done', { p_inquiry_id: id, p_request_id: order!, p_sent: false })
  const admin = await person(browser, 'admin')
  await admin.goto(offerCardPath(id))
  await expect(request(admin)).toContainText('The e-mail didn’t go out')
  await request(admin).getByRole('button', { name: 'Send again' }).click()
  await expect(request(admin)).not.toContainText('The e-mail didn’t go out')
  expect(await orders(id)).toEqual([{ state: 'asked', email_state: 'sent' }])

  await request(admin).getByRole('button', { name: 'Change deadline' }).click()
  await request(admin).getByLabel('New deadline').fill('2099-02-01')
  await request(admin).getByRole('button', { name: 'Save' }).click()
  await expect(request(admin)).toContainText('due 1 Feb 2099')

  const offer = admin.getByRole('region', { name: 'Client offer' })
  await offer.getByRole('checkbox', { name: 'This client has a custom offer' }).click()
  await expect(offer).toContainText('An offer has been asked for, withdraw that first.')
  await expect(offer.getByRole('checkbox', { name: 'This client has a custom offer' })).toBeChecked()

  admin.once('dialog', dialog => dialog.accept())
  await request(admin).getByRole('button', { name: 'Withdraw' }).click()
  await expect(request(admin).getByRole('button', { name: 'Ask for an offer' })).toBeVisible()
  expect(await orders(id)).toEqual([{ state: 'withdrawn', email_state: 'sent' }])
})

test('the link in the e-mail opens that card on its Offer tab, also when sign-in comes first', async ({ page }) => {
  const { id, name } = await client()
  await page.goto(offerCardPath(id))
  await page.waitForURL('**/login?next=*')
  await submitLogin(page, 'staff')
  await page.waitForURL(`**${offerCardPath(id)}`)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(name)
  await expect(request(page)).toBeVisible()
  await page.goto('/login')
  await page.waitForURL('**/today')
  await page.goto(offerCardPath(id))
  await expect(request(page)).toBeVisible()
})
