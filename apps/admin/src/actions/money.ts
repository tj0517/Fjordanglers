'use server'

import { dataChanged } from '@/lib/data-changed'
import { requireOwner } from '@fa/db/auth/guards'
import type { DbClient } from '@fa/db/db-client'
import { createServiceClient } from '@fa/db/server'
import { parsePrice } from '@fa/db/shared/guides/price-form'
import {
  AddFixedFeeInput, AddOneOffInput, CampaignCountryInput, ChangeFixedFeeInput, GoalsInput, MarkRefundInput, RemoveOneOffInput,
  SwitchOffFeeInput, TakeBackRefundInput,
} from '@fa/core/money/input'
import * as money from '@fa/core/money/write'
import type { SaveResult } from '@/lib/save-result'

// Week, Finances, Ads and the refund on the card (FA-A.40): the owner only. Each action: who is calling,
// then the shape of the input, then one @fa/core function. Arguments are `unknown`: anyone can post
// anything to a server action.

const refused = (message: string): SaveResult => ({ ok: false, reason: 'refused', message })
const BAD_AMOUNT = 'Enter an amount, for example 700 or 700.50.'

interface Schema<T> { safeParse(input: unknown): { success: true; data: T } | { success: false } }

async function save<T>(schema: Schema<T>, input: unknown, write: (value: T, db: DbClient, person: string) => Promise<void>): Promise<SaveResult> {
  const { userId } = await requireOwner()
  const parsed = schema.safeParse(input)
  if (!parsed.success) return refused('Not saved: this value is not valid.')
  let result: SaveResult = { ok: true }
  try {
    await write(parsed.data, createServiceClient(), userId)
  } catch (error) {
    if (error instanceof money.MoneyError) result = { ok: false, reason: error.stale ? 'stale' : 'refused', message: error.message }
    else {
      console.error('[admin/money] save failed:', error instanceof Error ? error.message : error)
      result = refused('Not saved. Please try again.')
    }
  }
  for (const path of ['/week', '/finances', '/ads']) await dataChanged(path)
  return result
}

function centsOf(amount: string): number {
  const cents = parsePrice(amount)
  if (cents == null) throw new money.MoneyError(BAD_AMOUNT)
  return cents
}

export async function saveGoals(input: unknown): Promise<SaveResult> {
  return save(GoalsInput, input, async (g, db, person) => money.saveGoals(db, g.year, {
    earnedEurCents: g.earned === '' ? null : centsOf(g.earned), bookingsPerMonth: g.bookingsPerMonth, adsMaxPercent: g.adsMaxPercent,
  }, person))
}

export async function addFixedFee(input: unknown): Promise<SaveResult> {
  return save(AddFixedFeeInput, input, async (fee, db) => money.addFixedFee(db, { name: fee.name, cents: centsOf(fee.amount), firstMonth: fee.firstMonth }))
}

export async function changeFixedFee(input: unknown): Promise<SaveResult> {
  return save(ChangeFixedFeeInput, input, async (fee, db) => money.changeFixedFee(db, fee.id, centsOf(fee.amount)))
}

export async function switchOffFixedFee(input: unknown): Promise<SaveResult> {
  return save(SwitchOffFeeInput, input, (fee, db) => money.switchOffFixedFee(db, fee.id, fee.lastMonth))
}

export async function addOneOffCost(input: unknown): Promise<SaveResult> {
  return save(AddOneOffInput, input, async (cost, db) => money.addOneOffCost(db, { name: cost.name, cents: centsOf(cost.amount), day: cost.day }))
}

export async function removeOneOffCost(input: unknown): Promise<SaveResult> {
  return save(RemoveOneOffInput, input, ({ id }, db) => money.removeOneOffCost(db, id))
}

export async function setCampaignCountry(input: unknown): Promise<SaveResult> {
  return save(CampaignCountryInput, input, ({ campaign, country }, db, person) => money.setCampaignCountry(db, campaign, country, person))
}

export async function markRefund(input: unknown): Promise<SaveResult> {
  return save(MarkRefundInput, input, async (refund, db, person) => {
    await money.markRefund(db, { inquiryId: refund.inquiryId, cents: centsOf(refund.amount), refundedOn: refund.refundedOn }, person)
      .finally(() => dataChanged(`/inquiries/${refund.inquiryId}`))
  })
}

export async function takeBackRefund(input: unknown): Promise<SaveResult> {
  return save(TakeBackRefundInput, input, async (refund, db, person) => {
    // Also when someone else took it back first: the card then shows the current state.
    await money.takeBackRefund(db, refund, person).finally(() => dataChanged(`/inquiries/${refund.inquiryId}`))
  })
}
