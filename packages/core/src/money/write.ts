/**
 * What the owner changes on the money screens (FA-A.40). SERVER-ONLY; the caller checks who is asking
 * (requireOwner) and passes the person. A refund and its event are one database function.
 */
import type { DbClient } from '@fa/db/db-client'
import { warsawToday } from '../inquiries/dates'
import { retryRefusals } from './refunds'
import type { AdCountry } from './rules'
import type { Goals } from './screens'

export class MoneyError extends Error {
  /** `stale`: someone did it first; the page shows the current state. */
  constructor(message: string, readonly stale = false) {
    super(message)
    this.name = 'MoneyError'
  }
}

type DbError = { code: string; message: string }
const sentence = (m: string) => m.charAt(0).toUpperCase() + m.slice(1) + '.'
/** Refusals whose text the database functions write for a person. */
const SPOKEN = ['55000', '22008']

function assertSaved(error: DbError | null): void {
  if (error == null) return
  if (error.code === 'FA409') throw new MoneyError(sentence(error.message), true)
  if (SPOKEN.includes(error.code) || error.message.startsWith('the refund ')) throw new MoneyError(sentence(error.message))
  if (error.code === 'P0002') throw new MoneyError('It no longer exists. The current state is shown.', true)
  if (error.code === '23514' || error.code === '22003') throw new MoneyError('Not saved: this value is not valid.')
  throw new Error(`money: ${error.message}`)
}

export async function saveGoals(db: DbClient, year: number, goals: Goals, person: string): Promise<void> {
  const { error } = await db.from('yearly_goals').upsert({
    year, earned_eur_cents: goals.earnedEurCents, bookings_per_month: goals.bookingsPerMonth, ads_max_percent: goals.adsMaxPercent,
    updated_at: new Date().toISOString(), updated_by: person,
  })
  assertSaved(error)
}

const thisMonth = () => warsawToday().slice(0, 7)

/** `firstMonth`, `lastMonth`: 'YYYY-MM'. */
export async function addFixedFee(db: DbClient, fee: { name: string; cents: number; firstMonth: string }): Promise<void> {
  const { error } = await db.rpc('add_fixed_fee', { p_name: fee.name, p_amount_cents: fee.cents, p_first_month: `${fee.firstMonth}-01` })
  assertSaved(error)
}

/** From this month on; the months before keep the old amount (tj, 2026-12-25). */
export async function changeFixedFee(db: DbClient, id: string, cents: number): Promise<void> {
  const { error } = await db.rpc('change_fixed_fee', { p_id: id, p_amount_cents: cents })
  assertSaved(error)
}

export async function switchOffFixedFee(db: DbClient, id: string, lastMonth: string): Promise<void> {
  if (lastMonth > thisMonth()) throw new MoneyError('The last month cannot be in the future.')
  const { data, error } = await db.from('fixed_costs')
    .update({ active: false, last_month: `${lastMonth}-01`, updated_at: new Date().toISOString() }).eq('id', id).eq('active', true).select('id')
  if (error?.code === '23514') throw new MoneyError('The last month cannot be before the first one.')
  assertSaved(error)
  if (data?.length !== 1) throw new MoneyError('This fee is already switched off.', true)
}

export async function addOneOffCost(db: DbClient, cost: { name: string; cents: number; day: string }): Promise<void> {
  if (cost.day > warsawToday()) throw new MoneyError('The day cannot be in the future.')
  const { error } = await db.rpc('add_one_off_cost', { p_name: cost.name, p_amount_cents: cost.cents, p_spent_on: cost.day })
  assertSaved(error)
}

export async function removeOneOffCost(db: DbClient, id: string): Promise<void> {
  const { data, error } = await db.from('manual_cost_entries').delete().eq('id', id).select('id')
  assertSaved(error)
  if (data?.length !== 1) throw new MoneyError('This cost is already removed.', true)
}

/** null: back to "Not assigned". */
export async function setCampaignCountry(db: DbClient, campaign: string, country: AdCountry | null, person: string): Promise<void> {
  const { error } = country == null
    ? await db.from('ad_campaign_countries').delete().eq('campaign_name', campaign)
    : await db.from('ad_campaign_countries').upsert({ campaign_name: campaign, country, set_at: new Date().toISOString(), set_by: person })
  assertSaved(error)
}

/** A refund made outside Stripe, in the currency of the deposit. */
export async function markRefund(db: DbClient, refund: { inquiryId: string; cents: number; refundedOn: string }, person: string): Promise<void> {
  const { error } = await db.rpc('mark_refund', { p_inquiry_id: refund.inquiryId, p_actor: person, p_amount_cents: refund.cents, p_refunded_on: refund.refundedOn })
  assertSaved(error)
}

/**
 * Only one marked by hand, only once. A Stripe refund that did not fit because of it is recorded right
 * after; if that fails, the refund is still taken back and the daily job records the other one.
 */
export async function takeBackRefund(db: DbClient, { inquiryId, refundId }: { inquiryId: string; refundId: string }, person: string): Promise<void> {
  const { error } = await db.rpc('take_back_refund', { p_refund_id: refundId, p_actor: person })
  assertSaved(error)
  await retryRefusals(db, inquiryId, 'app').catch((err: unknown) => {
    console.error('[money] refused refund not recorded after take back:', err instanceof Error ? err.message : 'unknown error')
  })
}
