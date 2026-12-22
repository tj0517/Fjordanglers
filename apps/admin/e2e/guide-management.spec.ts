/**
 * The guide card's APP, AGREEMENT proof, FILES and PHOTOS (FA-A.16): a real browser, the real app,
 * the local database and storage.
 */
import { expect, test, type Page } from '@playwright/test'
import { createTestGuide, localPsql, type TestGuide } from '@fa/db/testing/guide-facts'
import { createServiceClient } from '@fa/db/server'

const STAFF_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const PDF = { name: 'umowa_jan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 FA-A.16 e2e') }
const JPG = { name: 'river.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]) }

let guide: TestGuide

test.beforeEach(async ({ page }, info) => {
  guide = await createTestGuide(`E2E A16 ${info.title.slice(0, 20)} ${info.workerIndex}-${Date.now()}`)
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/inquiries')
})

test.afterEach(async () => {
  const svc = createServiceClient()
  for (const bucket of ['guide-files', 'guide-photos']) {
    const { data } = await svc.storage.from(bucket).list(guide.id)
    if (data != null && data.length > 0) await svc.storage.from(bucket).remove(data.map(o => `${guide.id}/${o.name}`))
  }
  localPsql(`delete from public.audit_log where table_name in ('guide_files', 'guide_photos') and coalesce(new_data, old_data)->>'guide_id' = '${guide.id}';`)
  await guide.remove()
})

/** Files and the app are one tab of the card, the agreement proof is on Details. */
const openTab = (page: Page, name: 'Details' | 'App & files') =>
  page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name }).click()

const sql = (query: string) => {
  const r = localPsql(query)
  if (!r.ok) throw new Error(r.err)
  return r.out
}

async function upload(page: Page, file: typeof PDF) {
  const files = page.getByRole('region', { name: 'Files' })
  await files.getByTestId('file-input').setInputFiles(file)
  await expect(files.getByRole('list', { name: 'Guide files' })).toContainText(file.name.replace(/\.pdf$/, ''))
}

test('a file uploaded by staff lands in the guide\'s private folder, becomes the agreement proof, audited with the person', async ({ page }) => {
  await page.goto(`/guides/${guide.id}?tab=files`)
  await expect(page.getByRole('region', { name: 'Files' })).toContainText('No files yet.')
  await upload(page, PDF)

  // The object is in this guide's folder of the private bucket, and its row and audit row name staff.
  const objects = sql(`select name from storage.objects where bucket_id = 'guide-files' and name like '${guide.id}/%'`).split('\n')
  expect(objects).toHaveLength(1)
  expect(objects[0]).toMatch(new RegExp(`^${guide.id}/[0-9a-f]{8}-umowa_jan\\.pdf$`))
  const path = objects[0]
  expect(sql(`select name || ' ' || mime_type || ' ' || uploaded_by from public.guide_files where path = '${path}'`))
    .toBe(`umowa_jan.pdf application/pdf ${STAFF_ID}`)

  await openTab(page, 'Details')
  const proof = page.getByTestId('agreement-proof')
  await expect(proof).toContainText('—')
  await proof.getByRole('button', { name: 'choose from files' }).click()
  await proof.getByRole('list', { name: 'Choose the proof' }).getByRole('button', { name: 'umowa_jan.pdf' }).click()
  await expect(proof).toContainText('umowa_jan.pdf')
  await expect(proof).toContainText('✓ confirmed (Stefan Seed (staff), ')
  await expect(proof.getByRole('button', { name: 'preview' })).toBeVisible()

  const value = (await guide.fields()).agreement_proof.confirmed
  expect(value).toMatchObject({ value: path, decidedBy: STAFF_ID, sourceKind: 'person' })
  expect(sql(`select operation || ' ' || changed_by from public.audit_log where table_name = 'guide_field_values' and record_id = '${value!.id}'`))
    .toBe(`INSERT ${STAFF_ID}`)
  expect(sql(`select operation || ' ' || changed_by from public.audit_log where table_name = 'guide_files' and new_data->>'path' = '${path}'`))
    .toBe(`INSERT ${STAFF_ID}`)

  // Preview: a signed link to the private object, valid a few minutes.
  // (Headless Chromium downloads a PDF instead of showing it, so the request is checked, not the page.)
  const signed = page.context().waitForEvent('request', r => /\/storage\/v1\/object\/sign\/guide-files\/.*token=/.test(r.url()))
  await openTab(page, 'App & files')
  await page.getByRole('region', { name: 'Files' }).getByRole('button', { name: 'preview' }).click()
  const request = await signed
  expect(new URL(request.url()).pathname).toBe(`/storage/v1/object/sign/guide-files/${path}`)
  const response = await request.response()
  expect(response?.status()).toBe(200)
})

test('deleting the file that is the agreement proof empties the proof', async ({ page }) => {
  await page.goto(`/guides/${guide.id}?tab=files`)
  await upload(page, PDF)
  await openTab(page, 'Details')
  const proof = page.getByTestId('agreement-proof')
  await proof.getByRole('button', { name: 'choose from files' }).click()
  await proof.getByRole('list', { name: 'Choose the proof' }).getByRole('button', { name: 'umowa_jan.pdf' }).click()
  await expect(proof.getByRole('button', { name: 'preview' })).toBeVisible()

  await openTab(page, 'App & files')
  page.once('dialog', d => { expect(d.message()).toContain('It is the agreement proof'); void d.accept() })
  await page.getByRole('region', { name: 'Files' }).getByRole('button', { name: 'delete' }).click()
  await expect(page.getByRole('region', { name: 'Files' })).toContainText('No files yet.')
  await openTab(page, 'Details')
  await expect(proof).toContainText('—')

  const fields = await guide.fields()
  expect(fields.agreement_proof.confirmed).toBeNull()
  expect(sql(`select count(*) from storage.objects where bucket_id = 'guide-files' and name like '${guide.id}/%'`)).toBe('0')
})

test('RED: a file of a type outside the list is refused before anything is stored', async ({ page }) => {
  await page.goto(`/guides/${guide.id}?tab=files`)
  await page.getByRole('region', { name: 'Files' }).getByTestId('file-input')
    .setInputFiles({ name: 'run.html', mimeType: 'text/html', buffer: Buffer.from('<p>') })
  await expect(page.getByRole('region', { name: 'Files' }).getByRole('alert')).toContainText('This type of file is not accepted')
  expect(sql(`select count(*) from storage.objects where bucket_id = 'guide-files' and name like '${guide.id}/%'`)).toBe('0')
})

test('a photo is added to the public gallery and deleted after the warning', async ({ page }) => {
  await page.goto(`/guides/${guide.id}?tab=photos`)
  const photos = page.getByRole('region', { name: 'Photos' })
  await expect(photos).toContainText('No photos yet.')
  await photos.getByTestId('photo-input').setInputFiles(JPG)
  await expect(photos.getByRole('img', { name: 'Photo 1' })).toBeVisible()

  const url = sql(`select url from public.guide_photos where guide_id = '${guide.id}'`)
  expect(url).toMatch(new RegExp(`/storage/v1/object/public/guide-photos/${guide.id}/[0-9a-f-]{36}\\.jpg$`))
  expect(sql(`select changed_by from public.audit_log where table_name = 'guide_photos' and new_data->>'url' = '${url}'`)).toBe(STAFF_ID)

  page.once('dialog', d => { expect(d.message()).toContain('No page of the site uses it'); void d.accept() })
  await photos.getByRole('button', { name: 'delete' }).click()
  await expect(photos).toContainText('No photos yet.')
  expect(sql(`select count(*) from public.guide_photos where guide_id = '${guide.id}'`)).toBe('0')
  expect(sql(`select count(*) from storage.objects where bucket_id = 'guide-photos' and name like '${guide.id}/%'`)).toBe('0')
  expect(sql(`select operation || ' ' || changed_by from public.audit_log where table_name = 'guide_photos' and old_data->>'url' = '${url}'`))
    .toBe(`DELETE ${STAFF_ID}`)
})

test('the invite and calendar links are shown once to copy, and the account line follows the guide', async ({ page }) => {
  await page.goto(`/guides/${guide.id}?tab=files`)
  const app = page.getByRole('region', { name: 'App' })
  await expect(app.getByTestId('app-account')).toContainText('No account.')
  await expect(app.getByTestId('app-push')).toContainText('off')
  await expect(app.getByTestId('app-calendar')).toContainText('not connected')

  await app.getByLabel('Invite e-mail').fill('jan@example.com')
  await app.getByRole('button', { name: 'Create invite link' }).click()
  await expect(app.getByTestId('app-account').getByTestId('one-time-link')).toContainText('/invite/')
  expect(sql(`select email || ' ' || created_by from public.guide_invites where guide_id = '${guide.id}' and revoked_at is null`))
    .toBe(`jan@example.com ${STAFF_ID}`)

  await app.getByRole('button', { name: 'New calendar link' }).click()
  await expect(app.getByTestId('app-calendar').getByTestId('one-time-link')).toContainText('/connect-calendar/')
  expect(sql(`select count(*) || ' ' || max(created_by::text) from public.guide_calendar_connect_links where guide_id = '${guide.id}'`))
    .toBe(`1 ${STAFF_ID}`)

  // Shown once: after a reload the link is gone, only its hash is stored.
  await page.reload()
  await expect(app.getByTestId('one-time-link')).toHaveCount(0)
  await expect(app.getByTestId('app-account')).toContainText('Invite open for jan@example.com')
})
