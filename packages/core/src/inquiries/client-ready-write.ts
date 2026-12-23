/**
 * The writes that make a paid client ready for their guide (FA-A.34). Each is one database function:
 * the change and its `inquiry_events` row in one transaction (20261223180000_fa_a34_client_ready.sql).
 * The dates are confirmed by confirmTripDates() (./care-write), as on "Opieka". Nothing is sent to anyone.
 *
 * `assignmentNo` is the assignment the person saw: when the guide was changed meanwhile, the write is
 * refused as stale instead of landing on another guide.
 */
import type { DbClient } from '@fa/db/db-client'
import type { EventActor } from '../events/emit'
import { call, CareError, personOf } from './care-write'
import { readGuideAmount, type GuideAmountForm } from './client-ready'

/** Assign the guide, or change them. What the previous guide answered is cleared. */
export async function assignGuide(
  client: DbClient, inquiryId: string, { guideId, assignmentNo, actor }: { guideId: string; assignmentNo: number; actor: EventActor },
): Promise<void> {
  const person = personOf(actor)
  await call(() => client.rpc('assign_guide', { p_inquiry_id: inquiryId, p_guide_id: guideId, p_actor: person, p_assignment_no: assignmentNo }))
}

/** "No dates: voucher": who allowed it and when. Refused once the dates are confirmed. */
export async function allowNoDates(client: DbClient, inquiryId: string, { actor }: { actor: EventActor }): Promise<void> {
  const person = personOf(actor)
  await call(() => client.rpc('allow_no_dates', { p_inquiry_id: inquiryId, p_actor: person }))
}

/** What the guide will receive, confirmed for the assignment the person saw. */
export async function setGuideAmount(
  client: DbClient, inquiryId: string, { form, assignmentNo, actor }: { form: GuideAmountForm; assignmentNo: number; actor: EventActor },
): Promise<void> {
  const person = personOf(actor)
  const read = readGuideAmount(form)
  if (!read.ok) throw new CareError(read.message)
  const { cents, currency, lines } = read.value
  await call(() => client.rpc('set_guide_amount', {
    p_inquiry_id: inquiryId, p_actor: person, p_assignment_no: assignmentNo,
    p_amount_cents: cents, p_currency: currency, p_lines: lines.map(({ name, cents: c }) => ({ name, cents: c })),
  }))
}
