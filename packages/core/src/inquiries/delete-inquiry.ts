/**
 * Deleting an inquiry for good (FA-A.38), for the owner only: the deposit link is switched off in Stripe,
 * then the rows go in one database transaction (inquiry_delete: who may, the name, no deposit), then the
 * files. The rows go before the files because a payment can land in between: the database refuses then,
 * and an inquiry that stays must keep its files. A file that could not be removed is removed by the
 * nightly job, from the ids the audit entry keeps.
 *
 * SERVER-ONLY. The caller has checked who is asking (requireOwner); the database checks it again.
 */
import type { DbClient } from '@fa/db/db-client'
import { CLIENT_OFFERS_BUCKET } from '@fa/db/shared/client-offer'
import { MESSAGE_ATTACHMENTS_BUCKET } from '@fa/db/shared/message-attachments'
import type { EventActor } from '../events/emit'
import { call, CareError, personOf } from './care-write'

export interface DeleteCheck {
  /** The client's name, to be typed. */
  name:        string
  /** A deposit was ever recorded, or the trip is Paid or Completed: it stays. */
  paid:        boolean
  linkId:      string | null
  /** The client has another inquiry, which takes over the imported conversation (tj 2026-12-25). */
  keepsImport: boolean
  /** The imported groups this client is in, and how many messages there are signed with exactly this name. */
  groups:      { title: string; messages: number }[]
}

/** What stands at the bottom of the card. Null: no such inquiry. */
export async function readDeleteCheck(client: DbClient, inquiryId: string): Promise<DeleteCheck | null> {
  const [inquiry, check] = await Promise.all([
    client.from('inquiries').select('angler_name, deposit_payment_link_id').eq('id', inquiryId).maybeSingle(),
    client.rpc('inquiry_delete_check', { p_inquiry_id: inquiryId }).maybeSingle(),
  ])
  const error = inquiry.error ?? check.error
  if (error != null) throw new Error(`delete check: ${error.message}`)
  if (inquiry.data == null || check.data == null) return null
  const groups = Array.isArray(check.data.groups) ? check.data.groups as { title: string | null; messages: number }[] : []
  return {
    name:        inquiry.data.angler_name,
    paid:        check.data.has_deposit,
    linkId:      inquiry.data.deposit_payment_link_id,
    keepsImport: check.data.other_inquiry != null,
    groups:      groups.map(({ title, messages }) => ({ title: title ?? 'Group', messages })),
  }
}

export interface DeleteDeps {
  /** Switches the link off in Stripe and closes its open payment pages. Throws when it did not. */
  closeLink: (linkId: string) => Promise<void>
}

const oneName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

/** `reindex`: a group lost this client's messages, so its search entries have to be made again. */
export async function deleteInquiry(
  client: DbClient, { inquiryId, name, actor }: { inquiryId: string; name: string; actor: EventActor }, deps: DeleteDeps,
): Promise<{ reindex: boolean }> {
  const person = personOf(actor)
  const check = await readDeleteCheck(client, inquiryId)
  if (check == null) throw new CareError('This inquiry was deleted already.', true)
  // The database refuses these too; asked first, so that the link of an inquiry that stays keeps working.
  if (check.paid) throw new CareError('A deposit was recorded, so this inquiry stays.')
  if (oneName(name) !== oneName(check.name)) throw new CareError('The name does not match.')
  if (check.linkId != null) await deps.closeLink(check.linkId)

  let left: { reviews: string[]; reindex: boolean } = { reviews: [], reindex: false }
  await call(async () => {
    const { data, error } = await client.rpc('inquiry_delete', {
      p_inquiry_id: inquiryId, p_actor: person, p_name: name, ...(check.linkId != null ? { p_link_off: check.linkId } : {}),
    })
    if (error == null) left = leftOf(data)
    return { error }
  })
  await removeFiles(client, inquiryId, left.reviews).catch((err: unknown) => {
    console.error(`[delete-inquiry] ${inquiryId}: files are left for the nightly job:`, err instanceof Error ? err.message : 'unknown error')
  })
  return { reindex: left.reindex }
}

function leftOf(value: unknown): { reviews: string[]; reindex: boolean } {
  const { reviews, reindex } = (value ?? {}) as { reviews?: unknown; reindex?: unknown }
  return { reviews: Array.isArray(reviews) ? reviews.filter((id): id is string => typeof id === 'string') : [], reindex: reindex === true }
}

// ─── Files ────────────────────────────────────────────────────────────────────

/** Buckets with a folder per inquiry; `offer-photos` is of the first version of the site. */
const INQUIRY_BUCKETS = [MESSAGE_ATTACHMENTS_BUCKET, CLIENT_OFFERS_BUCKET, 'offer-photos']
const REVIEW_BUCKET = 'review-media'
const PAGE = 100

/** Every file under a folder, however deep. */
async function filesUnder(client: DbClient, bucket: string, folder: string): Promise<string[]> {
  const files: string[] = []
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await client.storage.from(bucket).list(folder, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error != null) throw new Error(`${bucket}: ${error.message}`)
    for (const entry of data) {
      const path = `${folder}/${entry.name}`
      // A folder has no id.
      if (entry.id == null) files.push(...await filesUnder(client, bucket, path))
      else files.push(path)
    }
    if (data.length < PAGE) return files
  }
}

async function removeFolder(client: DbClient, bucket: string, folder: string): Promise<number> {
  const files = await filesUnder(client, bucket, folder)
  for (let i = 0; i < files.length; i += PAGE) {
    const { error } = await client.storage.from(bucket).remove(files.slice(i, i + PAGE))
    if (error != null) throw new Error(`${bucket}: ${error.message}`)
  }
  return files.length
}

async function removeFiles(client: DbClient, inquiryId: string, reviews: string[]): Promise<number> {
  const folders = [...INQUIRY_BUCKETS.map(bucket => [bucket, inquiryId]), ...reviews.map(id => [REVIEW_BUCKET, id])]
  const removed = await Promise.all(folders.map(([bucket, folder]) => removeFolder(client, bucket, folder)))
  return removed.reduce((sum, n) => sum + n, 0)
}

/** How far back the nightly job looks: long enough for a storage failure of a few days. */
const SWEEP_DAYS = 14

/** Nightly: the files of inquiries deleted lately that are still there. Normally none. */
export async function sweepDeletedFiles(client: DbClient, now: number = Date.now()): Promise<{ deleted: number; files: number }> {
  const { data, error } = await client.from('audit_log').select('record_id, new_data')
    .eq('table_name', 'inquiries').eq('operation', 'DELETE').not('new_data->reviews', 'is', null)
    .gte('changed_at', new Date(now - SWEEP_DAYS * 86_400_000).toISOString()).order('changed_at', { ascending: false }).limit(500)
  if (error != null) throw new Error(`deleted inquiries: ${error.message}`)
  let files = 0
  for (const { record_id: id, new_data: entry } of data) {
    if (id != null) files += await removeFiles(client, id, leftOf(entry).reviews)
  }
  return { deleted: data.length, files }
}
