/**
 * FA-A.18 — bot-instructions page: edit, Try (fake AI), Save, history, Restore.
 * A real browser, the real panel + site, the local database; PROVIDERS_DEV_FAKE keeps
 * the site's AI from calling Anthropic.
 */
import { expect, test } from '@playwright/test'
import { createServiceClient } from '@fa/db/server'
import { localPsql } from '@fa/db/testing/guide-facts'

const db = createServiceClient()

function sql(statement: string): void {
  const r = localPsql(statement)
  if (!r.ok) throw new Error(r.err)
}

type SeedEntry = { id: string; body: string; updated_at: string }
let instrEntry: SeedEntry | null = null

test.beforeAll(async () => {
  const { data } = await db
    .from('agent_knowledge')
    .select('id, body, updated_at')
    .eq('kind', 'instructions')
    .eq('active', true)
    .limit(1)
    .single()
  instrEntry = data ?? null
})

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/inquiries')
})

test.afterEach(() => {
  if (instrEntry == null) return
  sql(`begin;
    alter table public.agent_knowledge disable trigger user;
    update public.agent_knowledge
      set body = $$${instrEntry.body}$$,
          updated_at = '${instrEntry.updated_at}',
          updated_by = null
      where id = '${instrEntry.id}';
    alter table public.agent_knowledge enable trigger user;
    delete from public.audit_log
      where table_name = 'agent_knowledge' and record_id = '${instrEntry.id}';
    commit;`)
})

test('instructions page loads as staff and shows textarea', async ({ page }) => {
  await page.goto('/bot-settings/instructions')
  await expect(page.getByRole('heading', { name: 'Bot instructions' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Instructions' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Tone' })).toBeVisible()
  await expect(page.locator('textarea#bot-body')).toBeVisible()
  await expect(page.getByText('Some rules are fixed in code')).toBeVisible()
})

test('tab switch loads Tone content', async ({ page }) => {
  await page.goto('/bot-settings/instructions')
  await page.getByRole('tab', { name: 'Tone' }).click()
  // After click, URL should include ?tab=tone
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

test('edit → Try (fake AI) → Save → history shows entry → Restore', async ({ page }) => {
  if (instrEntry == null) test.skip()

  await page.goto('/bot-settings/instructions')

  // ── 1. Edit the body
  const textarea = page.locator('textarea#bot-body')
  await textarea.fill('E2E test instructions body.')

  // ── 2. Try-out (needs at least one inquiry; PROVIDERS_DEV_FAKE makes it fast)
  const tryBtn = page.getByRole('button', { name: 'Try' })
  if (await tryBtn.isEnabled()) {
    await tryBtn.click()
    // Fake draft reply appears (from fakeDraftComplete on the site)
    await expect(page.getByText('Draft the bot would write')).toBeVisible({ timeout: 30_000 })
  }

  // ── 3. Save
  const saveBtn = page.getByRole('button', { name: 'Save' })
  await expect(saveBtn).toBeEnabled()
  await saveBtn.click()
  await expect(page.getByRole('status')).toContainText('Saved.')

  // ── 4. Save button now disabled (no unsaved changes)
  await expect(saveBtn).toBeDisabled()

  // ── 5. Last-change header updated
  await expect(page.getByText('Last change:')).toBeVisible()

  // ── 6. History panel: open and find the entry
  await page.getByRole('button', { name: /Change history/ }).click()
  // A non-initial entry should appear
  await expect(page.getByRole('button', { name: 'Restore' }).first()).toBeVisible({ timeout: 10_000 })

  // ── 7. View original version
  const originalVersionRow = page.locator('text=Original version')
  await expect(originalVersionRow).toBeVisible()
  const viewBtn = originalVersionRow.locator('xpath=following-sibling::*//*[text()="View"]').first()
  await viewBtn.click()
  await expect(page.getByText('Historical version')).toBeVisible()
  await page.getByRole('button', { name: 'Close ✕' }).click()
  await expect(page.getByText('Historical version')).not.toBeVisible()

  // ── 8. Restore original
  const restoreBtn = originalVersionRow.locator('xpath=following-sibling::*//*[text()="Restore"]').first()
  await restoreBtn.click()
  await expect(page.getByRole('status')).toContainText('Restored.')

  // After restore, textarea holds original body
  await expect(page.locator('textarea#bot-body')).toHaveValue(instrEntry!.body)
})

test('unsaved-changes guard: switching tabs with dirty body shows confirm', async ({ page }) => {
  await page.goto('/bot-settings/instructions')
  await page.locator('textarea#bot-body').fill('I changed this.')

  // Set up a dialog handler: click Cancel (don't discard)
  page.once('dialog', dialog => dialog.dismiss())
  await page.getByRole('tab', { name: 'Tone' }).click()

  // Should still be on instructions tab (URL should NOT have ?tab=tone)
  await expect(page).not.toHaveURL(/[?&]tab=tone/)

  // Now accept the discard
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('tab', { name: 'Tone' }).click()
  await expect(page).toHaveURL(/[?&]tab=tone/)
})

test('disclaimer mentions fixed rules example', async ({ page }) => {
  await page.goto('/bot-settings/instructions')
  await expect(page.getByText('never promises that a guide is free on a date')).toBeVisible()
})
