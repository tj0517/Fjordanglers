'use server'

import { dataChanged } from '@/lib/data-changed'
import { after } from 'next/server'
import { requireOwner } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import { indexArchive } from '@fa/core/archive/indexing'
import { CareError } from '@fa/core/inquiries/care-write'
import { deleteInquiry } from '@fa/core/inquiries/delete-inquiry'
import { DeleteInquiryInput } from '@fa/core/inquiries/screen-input'
import { SiteError } from '@/lib/cms/public-site'
import { archiveDeps, deleteDeps } from '@/lib/core-deps'
import type { SaveResult } from '@/lib/save-result'

const refused = (message: string): SaveResult => ({ ok: false, reason: 'refused', message })

/** "Delete inquiry" (FA-A.38): the owner only, for good. The page goes back to the list after it. */
export async function removeInquiry(input: unknown): Promise<SaveResult> {
  const { userId } = await requireOwner()
  const parsed = DeleteInquiryInput.safeParse(input)
  if (!parsed.success) return refused('Not deleted: this value is not valid.')
  const { inquiryId, name } = parsed.data
  try {
    const { reindex } = await deleteInquiry(createServiceClient(), { inquiryId, name, actor: { kind: 'admin', id: userId } }, deleteDeps(inquiryId))
    // The rest of a group is searched again once it is indexed; a failure shows in Bot settings, Import.
    if (reindex) after(() => indexArchive(archiveDeps).catch(() => { console.error('[admin/delete-inquiry] indexing the group again failed') }))
  } catch (error) {
    if (error instanceof CareError) return { ok: false, reason: error.stale ? 'stale' : 'refused', message: `Not deleted. ${error.message}` }
    console.error('[admin/delete-inquiry] failed:', error instanceof Error ? error.message : 'unknown error')
    if (error instanceof SiteError) return refused(error.status === 409 && error.reason != null ? `Not deleted. ${error.reason}` : 'Not deleted: the payment link could not be switched off in Stripe. Please try again.')
    return refused('Not deleted. Please try again.')
  }
  for (const path of ['/inquiries', '/today', '/care', '/bot-settings/import']) await dataChanged(path)
  return { ok: true }
}
