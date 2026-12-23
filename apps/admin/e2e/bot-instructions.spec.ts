/**
 * FA-A.18 — bot-instructions page: edit, Try (fake AI), Save, history, Restore.
 * A real browser, the real panel + site, the local database; PROVIDERS_DEV_FAKE keeps
 * the site's AI from calling Anthropic.
 *
 * Note: Tabs renders <Link> elements in a <nav aria-label="Tabs">; they carry
 * data-tab="{key}" and aria-current="page" for the active one.
 * Use page.locator('[data-tab=...]') — not getByRole('tab') which finds nothing.
 */
import { expect, test } from '@playwright/test'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { localPsql } from '@fa/db/testing/guide-facts'

const db = createServiceClient()

function sql(statement: string): void {
  const r = localPsql(statement)
  if (!r.ok) throw new Error(r.err)
}

type SeedEntry = { id: string; body: string; updated_at: string; updated_by: string | null }
let instrEntry: SeedEntry
let testInquiry: Awaited<ReturnType<typeof createTestInquiries>>

test.beforeAll(async () => {
  const { data } = await db
    .from('agent_knowledge')
    .select('id, body, updated_at, updated_by')
    .eq('kind', 'instructions')
    .eq('active', true)
    .limit(1)
    .single()
  if (data == null) throw new Error('no active instructions entry in the local seed')
  instrEntry = data

  testInquiry = await createTestInquiries([{
    row: {},
    messages: [{ who: 'client', body: 'Hello, I want to book a fishing trip.', at: new Date().toISOString() }],
  }])
})

test.afterAll(async () => {
  await testInquiry?.remove()
})

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/inquiries')
})

test.afterEach(() => {
  const updatedByLiteral = instrEntry.updated_by != null ? `'${instrEntry.updated_by}'` : 'null'
  sql(`begin;
    alter table public.agent_knowledge disable trigger user;
    update public.agent_knowledge
      set body = $$${instrEntry.body}$$,
          updated_at = '${instrEntry.updated_at}',
          updated_by = ${updatedByLiteral}
      where id = '${instrEntry.id}';
    alter table public.agent_knowledge enable trigger user;
    delete from public.audit_log
      where table_name = 'agent_knowledge' and record_id = '${instrEntry.id}';
    commit;`)
})

test('instructions page loads as staff and shows textarea', async ({ page }) => {
  await page.goto('/bot-settings/instructions')
  await expect(page.getByRole('heading', { name: 'Bot instructions' })).toBeVisible()
  // Tabs are links in a nav, identified by data-tab attribute
  await expect(page.locator('[data-tab=instructions]')).toBeVisible()
  await expect(page.locator('[data-tab=tone]')).toBeVisible()
  await expect(page.locator('textarea#bot-body')).toBeVisible()
  await expect(page.getByText('Some rules are fixed in code')).toBeVisible()
})

test('tab switch loads Tone content', async ({ page }) => {
  await page.goto('/bot-settings/instructions')
  await page.locator('[data-tab=tone]').click()
  await expect(page).toHaveURL(/[?&]tab=tone/)
  await expect(page.locator('textarea#bot-body')).toBeVisible()
})

test('Save button enabled only when textarea is dirty', async ({ page }) => {
  await page.goto('/bot-settings/instructions')
  const save = page.getByRole('button', { name: 'Save' })
  await expect(save).toBeDisabled()

  await page.locator('textarea#bot-body').fill('Changed body for save test')
  await expect(save).toBeEnabled()
})

test('edit → Try (fake AI) → Save → Save again (idempotent) → history → Restore', async ({ page }) => {
  await page.goto('/bot-settings/instructions')

  // ── 1. Edit the body
  const textarea = page.locator('textarea#bot-body')
  await textarea.fill('E2E test instructions body.')

  // ── 2. Try-out (PROVIDERS_DEV_FAKE makes it fast; testInquiry is in the DB)
  await page.getByRole('button', { name: 'Try' }).click()
  await expect(page.getByText('Draft the bot would write')).toBeVisible({ timeout: 30_000 })

  // ── 3. Save
  const saveBtn = page.getByRole('button', { name: 'Save' })
  await expect(saveBtn).toBeEnabled()
  await saveBtn.click()
  await expect(page.getByRole('status')).toContainText('Saved.')

  // ── 4. Save button now disabled
  await expect(saveBtn).toBeDisabled()

  // ── 5. Edit again and save a second time (Save again after first Save)
  await textarea.fill('E2E test instructions body — second save.')
  await expect(saveBtn).toBeEnabled()
  await saveBtn.click()
  await expect(page.getByRole('status')).toContainText('Saved.')
  await expect(saveBtn).toBeDisabled()

  // ── 6. Last-change header updated
  await expect(page.getByText('Last change:')).toBeVisible()

  // ── 7. History panel: open and find the entry
  await page.getByRole('button', { name: /Change history/ }).click()
  await expect(page.getByRole('button', { name: 'Restore' }).first()).toBeVisible({ timeout: 10_000 })

  // ── 8. View original version
  const originalVersionRow = page.locator('text=Original version')
  await expect(originalVersionRow).toBeVisible()
  const viewBtn = originalVersionRow.locator('xpath=following-sibling::*//*[text()="View"]').first()
  await viewBtn.click()
  await expect(page.getByText('Historical version')).toBeVisible()
  await page.getByRole('button', { name: 'Close ✕' }).click()
  await expect(page.getByText('Historical version')).not.toBeVisible()

  // ── 9. Restore original
  const restoreBtn = originalVersionRow.locator('xpath=following-sibling::*//*[text()="Restore"]').first()
  await restoreBtn.click()
  await expect(page.getByRole('status')).toContainText('Restored.')
  await expect(page.locator('textarea#bot-body')).toHaveValue(instrEntry!.body)
})

test('unsaved-changes guard: switching tabs with dirty body shows confirm', async ({ page }) => {
  await page.goto('/bot-settings/instructions')
  await page.locator('textarea#bot-body').fill('I changed this.')

  // Cancel → stay on instructions
  page.once('dialog', dialog => dialog.dismiss())
  await page.locator('[data-tab=tone]').click()
  await expect(page).not.toHaveURL(/[?&]tab=tone/)

  // Accept → switch to tone
  page.once('dialog', dialog => dialog.accept())
  await page.locator('[data-tab=tone]').click()
  await expect(page).toHaveURL(/[?&]tab=tone/)
})

test('unsaved-changes guard: Restore with dirty body shows confirm', async ({ page }) => {

  await page.goto('/bot-settings/instructions')

  // Save to create a history entry
  const textarea = page.locator('textarea#bot-body')
  await textarea.fill('Version to restore.')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status')).toContainText('Saved.')

  // Dirty the textarea
  await textarea.fill('Unsaved changes now.')

  // Open history
  await page.getByRole('button', { name: /Change history/ }).click()
  await expect(page.getByRole('button', { name: 'Restore' }).first()).toBeVisible({ timeout: 10_000 })

  // Restore → should ask for confirmation when dirty
  page.once('dialog', dialog => dialog.dismiss())
  await page.getByRole('button', { name: 'Restore' }).first().click()
  // After dismiss: no "Restored." message
  await expect(page.getByRole('status')).not.toContainText('Restored.')
  // Textarea still has unsaved changes
  await expect(textarea).toHaveValue('Unsaved changes now.')
})

test('Instructions history does not appear in Tone history', async ({ page }) => {
  await page.goto('/bot-settings/instructions')

  // Save a body with a distinctive marker → creates an Instructions audit row
  const marker = `HIST-INSTRUX-${Date.now()}`
  await page.locator('textarea#bot-body').fill(marker)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status')).toContainText('Saved.')

  // Instructions history shows the saved entry (marker appears in body preview)
  await page.getByRole('button', { name: /Change history/ }).click()
  await expect(page.getByText(marker, { exact: false })).toBeVisible({ timeout: 10_000 })

  // Switch to Tone tab (body is clean — no confirm dialog)
  await page.locator('[data-tab=tone]').click()
  await expect(page).toHaveURL(/[?&]tab=tone/)

  // Open Tone history — the Instructions marker must NOT appear
  await page.getByRole('button', { name: /Change history/ }).click()
  await expect(page.getByText(marker, { exact: false })).not.toBeVisible()
})

test('disclaimer mentions fixed rules example', async ({ page }) => {
  await page.goto('/bot-settings/instructions')
  await expect(page.getByText('never promises that a guide is free on a date')).toBeVisible()
})
