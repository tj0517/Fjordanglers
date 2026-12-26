/** One notification to the guide, asked for by a person (FA-M.24, FA-A.38). SERVER-ONLY; the action has already asked who is calling. */
import { dataChanged } from '@/lib/data-changed'
import { NOT_NOTIFIED } from './offer-notice'
import type { SaveResult } from './save-result'

/** Every refusal and failure reads the same to the person; the log has the reason. */
export async function tellGuide(inquiryId: string, send: () => Promise<void>): Promise<SaveResult> {
  let result: SaveResult = { ok: true }
  try {
    await send()
  } catch (error) {
    console.error(`[admin/notify] inquiry ${inquiryId}: the guide was not notified:`, error instanceof Error ? error.message : 'unknown error')
    result = NOT_NOTIFIED
  }
  await dataChanged(`/inquiries/${inquiryId}`)
  return result
}
