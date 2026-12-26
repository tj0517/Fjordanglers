import { dataChanged } from '@/lib/data-changed'
import { GuideFactError } from '@fa/db/guides/facts-shared'
import { STALE, type SaveResult } from './save-result'

/** What a refused write on the guide's or the location's card says. SERVER-ONLY. */
export type FactMessages = Record<GuideFactError['code'], string>

export const FACT_MESSAGES: FactMessages = {
  not_found:       'This is not here any more. The current state is shown.',
  already_decided: STALE,
  clash:           'There is already a confirmed price for the same thing on the same days.',
  name_taken:      'This name is already taken.',
  bad_shape:       'An outline crosses itself, or two shapes overlap. Correct the drawing and save again.',
  in_use:          'There are prices pinned to this area now. Choose what happens to them.',
  invalid:         'Not saved: this value is not valid.',
  failed:          'Not saved. Please try again.',
}

export const refused = (message: string) => ({ ok: false as const, reason: 'refused' as const, message })

/** Runs the write, turns its refusal into a message, and refreshes the pages given either way. */
export async function saveFact(write: () => Promise<unknown>, messages: FactMessages, paths: string[]): Promise<SaveResult> {
  let result: SaveResult = { ok: true }
  try {
    await write()
  } catch (error) {
    const code = error instanceof GuideFactError ? error.code : 'failed'
    if (code === 'failed') console.error('[admin/guides] save failed:', error instanceof Error ? error.message : error)
    const stale = code === 'not_found' || code === 'already_decided' || code === 'in_use'
    result = { ok: false, reason: code === 'clash' ? 'clash' : stale ? 'stale' : 'refused', message: messages[code] }
  }
  for (const path of paths) await dataChanged(path)
  return result
}
