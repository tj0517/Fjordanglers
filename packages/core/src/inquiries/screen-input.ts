/** What the inquiry card may send to the server (FA-A.23) — the shape only; the engine checks the rest. */
import { z } from 'zod'
import { CARE_CONTACTS } from './care'
import { ALLOWED_DEPOSIT_CURRENCIES } from './deposit'
import { LOST_REASON_CODE_KEYS, STATUSES } from './state'

const inquiryId = z.uuid()
/** The phase the person saw; the engine refuses when the inquiry is in another one. */
const from = z.string().min(1).max(40)

export const InquiryIdSchema = inquiryId

export const ChangePhaseInput = z.object({
  inquiryId, from, to: z.enum(STATUSES),
  lostReasonCode: z.enum(LOST_REASON_CODE_KEYS).optional(),
  lostReason:     z.string().trim().max(2000).optional(),
  postponedUntil: z.iso.date().optional(),
})

/** `amount` as typed, "700" or "700.50": parsePrice() reads it into cents. */
export const RecordDepositInput = z.object({
  inquiryId, from, amount: z.string().max(40), currency: z.enum(ALLOWED_DEPOSIT_CURRENCIES), paidOn: z.iso.date(),
})

export const ChangeReturnDateInput = z.object({ inquiryId, from: z.iso.date(), to: z.iso.date() })

export const HandOverInput = z.object({ inquiryId })

/** "No follow-up" for a client who went silent (FA-A.47). */
export const NoFollowUpInput = z.strictObject({ inquiryId })

/** "Opieka" (FA-A.29): the trip dates a person confirms, and one care contact done. */
export const ConfirmTripDatesInput = z.object({ inquiryId, start: z.iso.date(), end: z.iso.date() })
/** Confirmed dates changed (FA-A.38). `from`: the dates the person saw. */
const tripDates = z.object({ start: z.iso.date(), end: z.iso.date() })
export const ChangeTripDatesInput = z.object({ inquiryId, from: tripDates, to: tripDates })
export const MarkCareDoneInput = z.object({ inquiryId, contact: z.enum(CARE_CONTACTS) })

/** "Guide sees this client" (FA-A.34). `assignmentNo`: the assignment the person saw. */
const assignmentNo = z.number().int().min(0).max(1_000_000)
export const ChooseGuideInput = z.object({ inquiryId, guideId: z.uuid(), assignmentNo })
export const AllowNoDatesInput = z.object({ inquiryId })
/** Amounts as typed: readGuideAmount() reads them into cents. */
export const GuideAmountInput = z.object({
  inquiryId, assignmentNo,
  amount:   z.string().max(40),
  currency: z.enum(ALLOWED_DEPOSIT_CURRENCIES),
  lines:    z.array(z.object({ name: z.string().max(120), amount: z.string().max(40) })).max(20),
})

/** A problem on a trip, and how it ended (FA-A.38). */
const story = z.string().trim().min(1).max(4000)
export const OpenIncidentInput = z.object({ inquiryId, what: story })
export const ResolveIncidentInput = z.object({ inquiryId, incidentId: z.uuid(), outcome: story })

/** "Delete inquiry" (FA-A.38): the client's name as typed. */
export const DeleteInquiryInput = z.object({ inquiryId, name: z.string().max(300) })

export const MarkReadInput = z.object({ inquiryId, seenThrough: z.iso.datetime({ offset: true }) })

/**
 * The panel → the site: switch off this link of this inquiry (apps/web/src/app/api/deposit-link-off).
 * `closePages`: the inquiry is about to be deleted, so payment pages opened from the link are closed too.
 */
export const SwitchOffLinkInput = z.strictObject({ inquiryId, linkId: z.string().regex(/^plink_\w{1,200}$/), closePages: z.literal(true).optional() })
