/**
 * FA-A.18 — bot-instructions page: edit, Try (fake AI), Save, history, Restore.
 * A real browser, the real panel + site, the local database; PROVIDERS_DEV_FAKE keeps
 * the site's AI from calling Anthropic.
 *
 * Note: Tabs renders <Link> elements in a <nav aria-label="Tabs">; they carry
 * data-tab="{key}" and aria-current="page" for the active one.
 * Use page.locator('[data-tab=...]') — not getByRole('tab') which finds nothing.
 */
import { expect, test, type Page } from '@playwright/test'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { localPsql } from '@fa/db/testing/guide-facts'

// All tests share one instructions entry in the DB; run them serially so a save
// in one test cannot race with another test's optimistic-lock check.
test.describe.configure({ mode: 'serial' })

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
  await page.waitForURL('**/today')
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

/**
 * Types over the whole text once the page listens: "Save" wakes up only then. The text drawn by the server can
 * be typed into a moment earlier, and what is typed then is lost or mixed with the old one when React takes over.
 */
async function type(page: Page, body: string) {
  const textarea = page.locator('textarea#bot-body')
  await expect(async () => {
    await textarea.fill(body)
    await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled({ timeout: 500 })
    await expect(textarea).toHaveValue(body, { timeout: 100 })
  }).toPass({ timeout: 10_000 })
}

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

  await type(page, 'Changed body for save test')
  await expect(save).toBeEnabled()
})

test('edit → Try (fake AI) → Save → Save again (idempotent) → history → Restore', async ({ page }) => {
  await page.goto('/bot-settings/instructions')

  // ── 1. Edit the body
  const textarea = page.locator('textarea#bot-body')
  await type(page, 'E2E test instructions body.')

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

  // ── 8. View original version (always the last entry in the list)
  const origViewBtn = page.getByRole('button', { name: 'View' }).last()
  await origViewBtn.click()
  await expect(page.getByText('Historical version')).toBeVisible()
  await page.getByRole('button', { name: /Close/ }).click()
  await expect(page.getByText('Historical version')).not.toBeVisible()

  // ── 9. Restore original
  const restoreBtn = page.getByRole('button', { name: 'Restore' }).last()
  await restoreBtn.click()
  await expect(page.getByRole('status')).toContainText('Restored.')
  await expect(page.locator('textarea#bot-body')).toHaveValue(instrEntry!.body)
})

test('unsaved-changes guard: switching tabs with dirty body shows confirm', async ({ page }) => {
  await page.goto('/bot-settings/instructions')
  await type(page, 'I changed this.')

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
  await type(page, 'Version to restore.')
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
  await expect(page.getByText('Restored.')).not.toBeVisible()
  // Textarea still has unsaved changes
  await expect(textarea).toHaveValue('Unsaved changes now.')
})

test('Instructions history does not appear in Tone history', async ({ page }) => {
  await page.goto('/bot-settings/instructions')

  // Save a body with a distinctive marker → creates an Instructions audit row
  const marker = `HIST-INSTRUX-${Date.now()}`
  await type(page, marker)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status')).toContainText('Saved.')

  // The history list shows only date + person; the body is revealed only after
  // clicking View.  Open the first entry and verify the marker is in the
  // "Historical version" overlay.
  await page.getByRole('button', { name: /Change history/ }).click()
  const firstViewBtn = page.getByRole('button', { name: 'View' }).first()
  await expect(firstViewBtn).toBeVisible({ timeout: 10_000 })
  await firstViewBtn.click()
  await expect(page.getByText('Historical version')).toBeVisible()
  await expect(page.locator('pre').filter({ hasText: marker })).toBeVisible()
  await page.getByRole('button', { name: 'Close \u2715' }).click()
  await expect(page.getByText('Historical version')).not.toBeVisible()

  // Switch to Tone tab (body is clean — no confirm dialog)
  await page.locator('[data-tab=tone]').click()
  await expect(page).toHaveURL(/[?&]tab=tone/)

  // Open Tone history — the Instructions marker must NOT appear in any entry.
  // Wait for history to settle without an arbitrary timeout.
  await page.getByRole('button', { name: /Change history/ }).click()
  const noEntriesMsg = page.getByText('No changes recorded yet.')
  const firstToneViewBtn = page.getByRole('button', { name: 'View' }).first()
  await expect(noEntriesMsg.or(firstToneViewBtn)).toBeVisible({ timeout: 10_000 })

  if (await noEntriesMsg.isVisible()) {
    // No Tone history entries — the marker cannot be there
  } else {
    const viewBtns = page.getByRole('button', { name: 'View' })
    const count = await viewBtns.count()
    for (let i = 0; i < count; i++) {
      await viewBtns.nth(i).click()
      await expect(page.getByText('Historical version')).toBeVisible()
      await expect(page.locator('pre')).not.toContainText(marker)
      await page.getByRole('button', { name: 'Close \u2715' }).click()
      await expect(page.getByText('Historical version')).not.toBeVisible()
    }
  }
})

test('tabs do nothing while a save is running', async ({ page }) => {
  const savedText = 'Body for tab-lock-during-save test.'
  await page.goto('/bot-settings/instructions')
  await type(page, savedText)

  // Count any discard dialogs (the guard must not open one while saving)
  let dialogCount = 0
  page.on('dialog', dialog => { dialogCount++; dialog.accept() })

  // Delay every server action POST so the save stays in-flight
  await page.route('**/bot-settings/instructions', async route => {
    if (route.request().method() === 'POST') {
      await new Promise<void>(r => setTimeout(r, 1500))
      await route.continue()
    } else {
      await route.continue()
    }
  })

  await page.getByRole('button', { name: 'Save' }).click()

  // While saving (saving=true → busy=true), switchKind returns immediately
  await page.locator('[data-tab=tone]').click()
  await expect(page).not.toHaveURL(/[?&]tab=tone/)

  // Let the save complete; then verify the guard held
  await expect(page.getByRole('status')).toContainText('Saved.', { timeout: 10_000 })
  await page.unroute('**/bot-settings/instructions')
  expect(dialogCount).toBe(0)
  await expect(page).not.toHaveURL(/[?&]tab=tone/)
  await expect(page.locator('[data-tab=instructions]')).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('textarea#bot-body')).toHaveValue(savedText)
})

test('tabs do nothing while a try is running', async ({ page }) => {
  await page.goto('/bot-settings/instructions')
  // Wait for inquiries to load so the Try button becomes enabled
  await expect(page.getByRole('button', { name: 'Try' })).toBeEnabled({ timeout: 10_000 })

  let dialogCount = 0
  page.on('dialog', dialog => { dialogCount++; dialog.accept() })

  // Count server-action POSTs.  The fix allows exactly one (the Try).  Without the fix
  // (trying not in switchKind), a second POST is fired for the tab switch.
  // The browser posts to **/bot-settings/instructions for server actions; it never
  // calls /api/bot-instructions-try directly (that is an internal server-to-server call
  // made by tryBotInstruction on the Next.js server, invisible to Playwright).
  let postCount = 0
  await page.route('**/bot-settings/instructions', async route => {
    if (route.request().method() === 'POST') {
      postCount++
      await new Promise<void>(r => setTimeout(r, 1500))
      await route.continue()
    } else {
      await route.continue()
    }
  })

  await page.getByRole('button', { name: 'Try' }).click()

  // Confirm the try is in-flight before clicking the tab
  await expect(page.getByRole('button', { name: 'Drafting…' })).toBeVisible({ timeout: 5_000 })

  // While trying (trying=true → busy=true), switchKind returns immediately — no second POST
  await page.locator('[data-tab=tone]').click()
  await expect(page).not.toHaveURL(/[?&]tab=tone/)

  // Let the try complete; then verify the guard held
  await expect(page.getByText('Draft the bot would write')).toBeVisible({ timeout: 10_000 })
  await page.unroute('**/bot-settings/instructions')
  // Only the Try POST — no second POST from a tab switch
  expect(postCount).toBe(1)
  expect(dialogCount).toBe(0)
  await expect(page).not.toHaveURL(/[?&]tab=tone/)
  await expect(page.locator('[data-tab=instructions]')).toHaveAttribute('aria-current', 'page')
})

test('tabs do nothing while a restore is running', async ({ page }) => {
  await page.goto('/bot-settings/instructions')

  // Save once so the history panel has a Restore button
  await type(page, 'Body for restore-tab-lock test.')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status')).toContainText('Saved.')

  // Open history — Restore button enabled, body is now clean (no discard dialog)
  await page.getByRole('button', { name: /Change history/ }).click()
  const restoreBtn = page.getByRole('button', { name: 'Restore' }).first()
  await expect(restoreBtn).toBeVisible({ timeout: 10_000 })
  await expect(restoreBtn).toBeEnabled()

  let dialogCount = 0
  page.on('dialog', dialog => { dialogCount++; dialog.accept() })

  // Delay every server action POST so the restore stays in-flight
  await page.route('**/bot-settings/instructions', async route => {
    if (route.request().method() === 'POST') {
      await new Promise<void>(r => setTimeout(r, 1500))
      await route.continue()
    } else {
      await route.continue()
    }
  })

  await restoreBtn.click()

  // While restoring (restoring=true → busy=true), switchKind returns immediately
  await page.locator('[data-tab=tone]').click()
  await expect(page).not.toHaveURL(/[?&]tab=tone/)

  // Let the restore complete; then verify the guard held
  await expect(page.getByRole('status')).toContainText('Restored.', { timeout: 10_000 })
  await page.unroute('**/bot-settings/instructions')
  expect(dialogCount).toBe(0)
  await expect(page).not.toHaveURL(/[?&]tab=tone/)
  await expect(page.locator('[data-tab=instructions]')).toHaveAttribute('aria-current', 'page')
})

test('Restore is disabled while a tab is loading', async ({ page }) => {
  await page.goto('/bot-settings/instructions')

  // Save once so the history panel has a Restore button
  await type(page, 'Body for Restore-disabled-during-load test.')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status')).toContainText('Saved.')

  // Open history panel → Restore button enabled
  await page.getByRole('button', { name: /Change history/ }).click()
  const restoreBtn = page.getByRole('button', { name: 'Restore' }).first()
  await expect(restoreBtn).toBeVisible({ timeout: 10_000 })
  await expect(restoreBtn).toBeEnabled()

  // Delay the tab-switch action so switching=true (and busy=true) stays long enough to assert
  await page.route('**/bot-settings/instructions', async route => {
    if (route.request().method() === 'POST') {
      await new Promise<void>(r => setTimeout(r, 1500))
      await route.continue()
    } else {
      await route.continue()
    }
  })

  // Click Tone — setSwitching(true) fires synchronously → busy=true → Restore disabled
  await page.locator('[data-tab=tone]').click()
  await expect(restoreBtn).toBeDisabled()

  // Let the switch complete
  await expect(page).toHaveURL(/[?&]tab=tone/, { timeout: 10_000 })
  await page.unroute('**/bot-settings/instructions')
})

test('failed tab load shows "Connection error." not no-entry message, Retry reloads', async ({ page }) => {
  await page.goto('/bot-settings/instructions')

  // Fail the tab-switch action by returning HTTP 200 with an unparseable body.
  // Next.js 16 retries server actions on non-2xx / abort responses before the
  // caller's .catch() fires; it retries once after a 200+invalid parse failure.
  // We therefore block the first two POSTs (original + one internal retry) so the
  // error finally reaches switchKind's .catch(), which sets loadError.
  // The third POST (Retry button click) goes through normally.
  let postsSeen = 0
  await page.route('**/bot-settings/instructions', async route => {
    if (route.request().method() === 'POST') {
      postsSeen++
      if (postsSeen <= 2) {
        await route.fulfill({ status: 200, contentType: 'text/plain', body: 'parse-error-bait' })
      } else {
        await route.continue()
      }
    } else {
      await route.continue()
    }
  })

  // Switch to Tone — both attempts fail → .catch() sets loadError → error panel
  await page.locator('[data-tab=tone]').click()

  // Error panel: <p role="alert"> (not the Next.js route-announcer <div role="alert">)
  // The locator targets the paragraph specifically so there is no strict-mode violation.
  await expect(page.locator('p[role="alert"]')).toContainText('Connection error.', { timeout: 10_000 })
  await expect(page.getByText(/no single active/)).not.toBeVisible()

  // Retry (third POST) succeeds → editor loads; error panel gone; Tone is active
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.locator('textarea#bot-body')).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('p[role="alert"]')).not.toBeVisible()
  await expect(page).toHaveURL(/[?&]tab=tone/)
  await expect(page.locator('[data-tab=tone]')).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('textarea#bot-body')).not.toBeEmpty()

  await page.unroute('**/bot-settings/instructions')
})


test('disclaimer mentions fixed rules example', async ({ page }) => {
  await page.goto('/bot-settings/instructions')
  await expect(page.getByText('never promises that a guide is free on a date')).toBeVisible()
})
