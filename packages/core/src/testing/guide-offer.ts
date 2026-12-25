/**
 * A paid client a guide may see, and an offer confirmed for that guide (FA-M.24), for tests of the panel,
 * the site and the guide app. Made with the functions the panel uses, never with rows that skip their
 * rules. Local stack only; everything in it is invented. The offer has a row, no file in the bucket.
 */
import { randomUUID } from 'node:crypto'
import type { DbClient } from '@fa/db/db-client'
import type { EventActor } from '../events/emit'
import { confirmTripDates } from '../inquiries/care-write'
import { allowNoDates, assignGuide, setGuideAmount } from '../inquiries/client-ready-write'
import type { OfferFieldName } from '../offers/fields'
import { finishOfferReading, publishOffer, readOfferReading, startOfferReading, tickOfferField, typeOfferField } from '../offers/offer-reading'

/** The columns of a paid trip. */
export const PAID_TRIP = { status: 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-12-01T10:00:00Z' }

/** Assigns the guide, also when another one was; the amount then has to be confirmed again. */
export async function assignTestGuide(db: DbClient, inquiryId: string, guideId: string, actor: EventActor): Promise<void> {
  await assignGuide(db, inquiryId, { guideId, assignmentNo: await assignmentNoOf(db, inquiryId), actor })
}
export async function confirmTestAmount(db: DbClient, inquiryId: string, actor: EventActor): Promise<void> {
  await setGuideAmount(db, inquiryId, { form: { amount: '2000', currency: 'EUR', lines: [] }, assignmentNo: await assignmentNoOf(db, inquiryId), actor })
}
async function assignmentNoOf(db: DbClient, inquiryId: string): Promise<number> {
  const { data } = await db.from('inquiries').select('guide_assignment_no').eq('id', inquiryId).single().throwOnError()
  return data.guide_assignment_no
}

/** Guide, dates (or a voucher without them) and amount: this guide sees this client. */
export async function showToGuide(
  db: DbClient, inquiryId: string, { guideId, dates, actor }: { guideId: string; dates: { start: string; end: string } | 'voucher'; actor: EventActor },
): Promise<void> {
  await assignTestGuide(db, inquiryId, guideId, actor)
  if (dates === 'voucher') await allowNoDates(db, inquiryId, { actor })
  else await confirmTripDates(db, inquiryId, { ...dates, actor })
  await confirmTestAmount(db, inquiryId, actor)
}

export interface TestOffer {
  fileId:  string
  /** A person changes a field after "Confirm"; the guide keeps what was confirmed. */
  type:    (field: OfferFieldName, value: string) => Promise<void>
  confirm: () => Promise<void>
}

/** A file whose `fields` are read; those of `ticked` (all of them by default) are ticked, then "Confirm" unless told not to. */
export async function addTestOffer(
  db: DbClient, inquiryId: string,
  { fields, ticked = Object.keys(fields) as OfferFieldName[], confirm = true, replaces, actor }:
  { fields: Partial<Record<OfferFieldName, string>>; ticked?: OfferFieldName[]; confirm?: boolean; replaces?: string; actor: EventActor },
): Promise<TestOffer> {
  const actorId = actor.id ?? ''
  if (replaces == null) await db.rpc('client_offer_mark', { p_inquiry_id: inquiryId, p_actor: actorId, p_on: true }).throwOnError()
  const { data: fileId } = await db.rpc('client_offer_file_add', {
    p_inquiry_id: inquiryId, p_actor: actorId, p_path: `${inquiryId}/${randomUUID()}/Offer.pdf`, p_name: 'Offer.pdf', p_mime_type: 'application/pdf', p_size_bytes: 10,
    p_expected_file_id: replaces,
  }).throwOnError()
  const file = { inquiryId, fileId }
  const attempt = await startOfferReading(db, { ...file, actor })
  await finishOfferReading(db, { ...file, attempt }, async () => ({
    state: 'done', model: 'test', usage: { inputTokens: 1, outputTokens: 1 },
    fields: Object.fromEntries(Object.entries(fields).map(([field, value]) => [field, [{ value, passages: [{ quote: 'words of the file', page: 1 }] }]])),
  }))
  const view = () => readOfferReading(db, inquiryId, fileId)
  const ref = async (field: OfferFieldName) => ({ ...file, field, rev: (await view()).fields.find(f => f.field === field)?.rev ?? -1, actor })
  for (const field of ticked) {
    if ((await view()).fields.find(f => f.field === field)?.ticked !== true) await tickOfferField(db, { ...await ref(field), on: true })
  }
  const offer: TestOffer = {
    fileId,
    type:    async (field, value) => typeOfferField(db, { ...await ref(field), value }),
    confirm: async () => publishOffer(db, { ...file, rev: (await view()).rev, actor }),
  }
  if (confirm) await offer.confirm()
  return offer
}

/** One browser of the login for each ending, with notifications on; the endings steer PUSH_DEV_FAKE ("-fails", "-gone"). */
export async function addTestDevices(db: DbClient, userId: string, endings: readonly string[]): Promise<string[]> {
  const endpoints = endings.map(ending => `https://fcm.googleapis.com/fcm/send/test-${randomUUID()}${ending}`)
  for (const endpoint of endpoints) {
    await db.rpc('save_push_subscription', { p_user_id: userId, p_endpoint: endpoint, p_p256dh: 'B'.repeat(87), p_auth: 'a'.repeat(22) }).throwOnError()
  }
  return endpoints
}
