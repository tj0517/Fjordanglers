/** What the money screens may send to the server (FA-A.40): the shape only; the database checks the rest. */
import { z } from 'zod'
import { AD_COUNTRIES } from './rules'

/** As typed, "700" or "700.50": parsePrice() reads it into cents. */
const amount = z.string().trim().min(1).max(40)
const name = z.string().trim().min(1).max(120)
/** 'YYYY-MM' */
const month = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/)

export const GoalsInput = z.strictObject({
  year:             z.number().int().min(2025).max(2100),
  /** Empty: no such goal. */
  earned:           z.string().trim().max(40),
  bookingsPerMonth: z.number().int().min(1).max(10_000).nullable(),
  adsMaxPercent:    z.number().int().min(1).max(100).nullable(),
})
export const AddFixedFeeInput = z.strictObject({ name, amount, firstMonth: month })
export const ChangeFixedFeeInput = z.strictObject({ id: z.uuid(), amount })
export const SwitchOffFeeInput = z.strictObject({ id: z.uuid(), lastMonth: month })
export const AddOneOffInput = z.strictObject({ name, amount, day: z.iso.date() })
export const RemoveOneOffInput = z.strictObject({ id: z.uuid() })
export const CampaignCountryInput = z.strictObject({ campaign: z.string().min(1).max(300), country: z.enum(AD_COUNTRIES).nullable() })
export const MarkRefundInput = z.strictObject({ inquiryId: z.uuid(), amount, refundedOn: z.iso.date() })
export const TakeBackRefundInput = z.strictObject({ inquiryId: z.uuid(), refundId: z.uuid() })
