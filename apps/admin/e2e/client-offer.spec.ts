/**
 * The client's own offer (FA-A.35): marked and uploaded on the Offer tab, attached to a reply, sent by
 * e-mail and opened from the conversation. A real browser, the real panel, site, database and storage;
 * the AI is the site's local fake and Resend is RESEND_DEV_FAKE: nothing leaves the machine.
 */
import { expect, test, type Locator, type Page } from '@playwright/test'
import { officeFile, pdfFile } from '@fa/core/testing/office-files'
import { createServiceClient } from '@fa/db/server'
import { MESSAGE_ATTACHMENTS_BUCKET, storedAttachmentsOf } from '@fa/db/shared/message-attachments'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { sha256 } from '@fa/db/testing/memory-storage'

const PDF = { name: 'Smith_Iceland_Offer.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdfFile('first')) }
const WORD = { name: 'Smith_Iceland_Offer.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(officeFile('docx', 'second')) }
const PHOTO = { name: 'cabin.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000)]) }

const db = createServiceClient()
let inquiries: Awaited<ReturnType<typeof createTestInquiries>>
let id: string

test.beforeEach(async ({ page }) => {
  inquiries = await createTestInquiries([{ row: { angler_name: `E2E offer file ${Date.now()}`, angler_phone: '+1 415 555 0177', message: 'Two of us, March?' } }])
  id = inquiries.ids[0]
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/inquiries')
})
test.afterEach(async () => {
  const [{ data: files }, { data: messages }] = await Promise.all([
    db.from('client_offer_files').select('path').eq('inquiry_id', id),
    db.from('messages').select('media').eq('inquiry_id', id),
  ])
  const sent = (messages ?? []).flatMap(m => storedAttachmentsOf(m.media).map(f => f.path))
  if (files?.length) await db.storage.from('client-offers').remove(files.map(f => f.path))
  if (sent.length > 0) await db.storage.from(MESSAGE_ATTACHMENTS_BUCKET).remove(sent)
  await inquiries.remove()
})

const offerCard = (page: Page) => page.getByRole('region', { name: 'Client offer' })
const reply = (page: Page) => page.getByRole('region', { name: 'Reply' })
const marker = (page: Page) => offerCard(page).getByRole('checkbox', { name: 'This client has a custom offer' })
const pick = (page: Page, file: typeof PDF) => offerCard(page).getByLabel('Offer file to upload').setInputFiles(file)
const attached = (page: Page) => reply(page).getByRole('list', { name: 'Attached files' }).getByRole('listitem')

async function markAndUpload(page: Page) {
  await page.goto(`/inquiries/${id}?tab=offer`)
  await marker(page).check()
  await expect(offerCard(page)).toContainText('No file yet')
  await pick(page, PDF)
  await expect(offerCard(page).getByRole('button', { name: PDF.name })).toBeVisible()
}
async function draftReply(page: Page) {
  await reply(page).getByRole('button', { name: 'Generate draft' }).click()
  await expect(reply(page).getByRole('textbox', { name: 'Draft' })).not.toHaveValue('')
}
async function downloaded(page: Page, name: Locator) {
  const [download] = await Promise.all([page.waitForEvent('download'), name.click()])
  const chunks: Buffer[] = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer)
  return sha256(Buffer.concat(chunks))
}
const messages = async () => (await db.from('messages').select('status, media').eq('inquiry_id', id)).data!

test('marker → PDF → replaced with Word → attached and sent with one more file; the conversation keeps what was sent', async ({ page }) => {
  await markAndUpload(page)
  await pick(page, WORD)
  await expect(offerCard(page).getByText('Previous files (1)')).toBeVisible()
  await offerCard(page).getByText('Previous files (1)').click()
  await expect(offerCard(page).getByRole('button', { name: WORD.name })).toBeVisible()
  await expect(offerCard(page).getByRole('list', { name: 'Previous files' }).getByRole('button', { name: PDF.name })).toBeVisible()

  await page.goto(`/inquiries/${id}`)
  await reply(page).getByRole('button', { name: 'Attach offer' }).click()
  await reply(page).getByLabel('Files to attach').setInputFiles(PHOTO)
  await expect(attached(page)).toHaveCount(2)
  await draftReply(page)
  await reply(page).getByRole('button', { name: 'Send' }).click()
  const files = page.getByRole('region', { name: 'Conversation' }).getByRole('list', { name: 'Files' })
  await expect(files.getByRole('listitem')).toHaveCount(2)
  await expect(files).toContainText('cabin.jpg · 2 KB')
  await expect(attached(page)).toHaveCount(0)

  const [message] = await messages()
  expect(message.status).toBe('sent')
  const stored = storedAttachmentsOf(message.media).find(f => f.name === WORD.name)!
  const { data: current } = await db.from('client_offer_files').select('path').eq('inquiry_id', id).is('retired_at', null).single()
  const bytes = async (bucket: string, path: string) => new Uint8Array(await (await db.storage.from(bucket).download(path)).data!.arrayBuffer())
  const sent = sha256(await bytes(MESSAGE_ATTACHMENTS_BUCKET, stored.path))
  expect(sent).toBe(sha256(await bytes('client-offers', current!.path)))
  expect(sent).toBe(sha256(WORD.buffer))
  // The phase is not changed by sending the offer.
  expect((await db.from('inquiry_events').select('id').eq('inquiry_id', id).eq('type', 'status.changed')).data).toEqual([])

  await page.goto(`/inquiries/${id}?tab=offer`)
  await pick(page, { ...WORD, buffer: Buffer.from(officeFile('docx', 'third')) })
  await expect(offerCard(page).getByText('Previous files (2)')).toBeVisible()
  await page.goto(`/inquiries/${id}`)
  expect(await downloaded(page, files.getByRole('button', { name: WORD.name }))).toBe(sha256(WORD.buffer))
  const [tab] = await Promise.all([page.waitForEvent('popup'), files.getByRole('button', { name: PHOTO.name }).click()])
  await tab.waitForURL(/message-attachments\/.*cabin\.jpg/)

  await page.goto(`/inquiries/${id}?tab=history`)
  for (const what of ['Marked: has a custom offer', 'Client offer file added', 'Client offer file replaced']) await expect(page.getByText(what).first()).toBeVisible()
})

test('RED: the offer replaced after "Attach offer": nothing is sent, the text and the other file stay, and it can be attached again', async ({ page, context }) => {
  await markAndUpload(page)
  await page.goto(`/inquiries/${id}`)
  await reply(page).getByRole('button', { name: 'Attach offer' }).click()
  await reply(page).getByLabel('Files to attach').setInputFiles(PHOTO)
  await expect(attached(page)).toHaveCount(2)
  await draftReply(page)
  await reply(page).getByRole('textbox', { name: 'Draft' }).fill('My own words')

  const other = await context.newPage()
  await other.goto(`/inquiries/${id}?tab=offer`)
  await pick(other, WORD)
  await expect(offerCard(other).getByText('Previous files (1)')).toBeVisible()

  await reply(page).getByRole('button', { name: 'Send' }).click()
  await expect(reply(page)).toContainText('The offer file has changed. Attach it again.')
  await expect(reply(page).getByRole('textbox', { name: 'Draft' })).toHaveValue('My own words')
  await expect(attached(page)).toHaveText([/cabin\.jpg/])
  expect((await messages()).map(m => m.status)).toEqual(['draft'])

  await reply(page).getByRole('button', { name: 'Attach offer' }).click()
  await expect(attached(page)).toHaveText([/Smith_Iceland_Offer\.docx/, /cabin\.jpg/])
  await reply(page).getByRole('button', { name: 'Send' }).click()
  await expect(page.getByRole('region', { name: 'Conversation' }).getByRole('list', { name: 'Files' })).toContainText(WORD.name)
})

test('refusals, Remove, the marker off and on, and SMS', async ({ page }) => {
  await page.goto(`/inquiries/${id}`)
  await expect(reply(page).getByRole('button', { name: 'Attach file' })).toBeVisible()
  await expect(reply(page).getByRole('button', { name: 'Attach offer' })).toHaveCount(0)

  await markAndUpload(page)
  await pick(page, { name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# offer') })
  await expect(offerCard(page)).toContainText('Only PDF or Word (.docx) files.')
  await pick(page, { ...WORD, buffer: Buffer.from(officeFile('xlsx')) })
  await expect(offerCard(page)).toContainText('Only PDF or Word (.docx) files.')
  await expect(offerCard(page).getByText(/Previous files/)).toHaveCount(0)

  await marker(page).uncheck()
  await expect(offerCard(page).getByRole('button', { name: PDF.name })).toHaveCount(0)
  await marker(page).check()
  await expect(offerCard(page).getByRole('button', { name: PDF.name })).toBeVisible()

  await page.goto(`/inquiries/${id}`)
  await reply(page).getByRole('button', { name: 'Attach offer' }).click()
  await reply(page).getByRole('radio', { name: 'SMS (USA/Canada only)' }).check()
  await expect(reply(page)).toContainText('Files go only with an e-mail to the client. Remove them or switch back.')
  await expect(reply(page).getByRole('button', { name: /^Attach/ })).toHaveCount(0)
  await reply(page).getByRole('button', { name: `Remove ${PDF.name}` }).click()
  await expect(reply(page)).not.toContainText('Files go only with an e-mail')

  await page.goto(`/inquiries/${id}?tab=offer`)
  page.once('dialog', dialog => dialog.accept())
  await offerCard(page).getByRole('button', { name: 'Remove' }).click()
  await expect(offerCard(page)).toContainText('No file yet')
  await expect(offerCard(page).getByText('Previous files (1)')).toBeVisible()
})
