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

/** "Opieka" (FA-A.29): the trip dates a person confirms, and one care contact done. */
export const ConfirmTripDatesInput = z.object({ inquiryId, start: z.iso.date(), end: z.iso.date() })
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

export const MarkReadInput = z.object({ inquiryId, seenThrough: z.iso.datetime({ offset: true }) })

/** The panel → the site: switch off this link of this inquiry (apps/web/src/app/api/deposit-link-off). */
export const SwitchOffLinkInput = z.strictObject({ inquiryId, linkId: z.string().regex(/^plink_\w{1,200}$/) })
