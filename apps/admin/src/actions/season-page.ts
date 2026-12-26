'use server'

import { dataChanged } from '@/lib/data-changed'
import { z } from 'zod'
import { requireStaff } from '@fa/db/auth/guards'
import { saveSeasonPage } from '@fa/db/season-page'
import { checkSeasonPageTexts, type SeasonPageErrors } from '@fa/db/shared/season-page/texts'

export type SeasonPageSaveResult = { ok: true } | { ok: false; message: string; errors: SeasonPageErrors }

const inputSchema = z.object({ texts: z.unknown(), visible: z.boolean() })
const NOT_SAVED = 'Not saved. Please try again.'

/** Saves the texts of /2027 and whether the page is on. The site shows a change at once. */
export async function saveSeasonPageTexts(input: unknown): Promise<SeasonPageSaveResult> {
  const { userId } = await requireStaff()
  const parsed = inputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: NOT_SAVED, errors: {} }
  const checked = checkSeasonPageTexts(parsed.data.texts)
  if (!checked.ok) return { ok: false, message: 'Not saved: correct the marked fields.', errors: checked.errors }
  try {
    if (!await saveSeasonPage(checked.texts, parsed.data.visible, userId)) return { ok: false, message: 'The page has no row to save into. Tell a developer.', errors: {} }
  } catch (error) {
    console.error('[admin/season-page] save failed:', error instanceof Error ? error.message : error)
    return { ok: false, message: NOT_SAVED, errors: {} }
  }
  await dataChanged('/season-page')
  return { ok: true }
}
