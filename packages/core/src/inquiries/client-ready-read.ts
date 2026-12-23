/**
 * What the panel shows and suggests about a paid client and their guide (FA-A.34): the section "Guide
 * sees this client" on the card, and the same forms opened from the list. SERVER-ONLY, guarded by the
 * caller. Null: no such inquiry, or a trip this is not about. Throws when anything cannot be read.
 */
import { createServiceClient } from '@fa/db/server'
import { currentOffer } from '../offers/card-offer'
import { prefillDates, type TripDates } from './care'
import {
  askedDatesText, confirmedAmount, confirmedDates, hasNoDatesException, isReadyTrip, missingFor, READY_COLUMNS,
  savedAmount, suggestAmount, type GuideAmount, type MissingItem,
} from './client-ready'
import { isDepositCurrency } from './deposit'

export interface ClientReady {
  inquiryId:    string
  /** Which assignment the person looks at; every save sends it back. */
  assignmentNo: number
  guide:        { id: string; name: string; hasAccount: boolean } | null
  dates:        TripDates | null
  noDates:      boolean
  /** "early May", "3–6 May 2027"; null when the client named none. */
  askedDates:   string | null
  datesPrefill: TripDates | null
  /** Confirmed for this assignment. */
  amount:       GuideAmount | null
  /** For the field, until a person saves it. */
  amountPrefill: GuideAmount | null
  missing:      MissingItem[]
}

const COLUMNS = `
  id, requested_dates, deposit_amount_cents, deposit_currency, deal_currency, internal_deal_total_eur, internal_commission_eur,
  guide:guides!inquiries_assigned_guide_id_fkey(id, full_name, user_id), ${READY_COLUMNS}
` as const

const code = (currency: string) => currency.trim().toUpperCase()

export async function readClientReady(inquiryId: string): Promise<ClientReady | null> {
  const db = createServiceClient()
  const { data: row, error } = await db.from('inquiries').select(COLUMNS).eq('id', inquiryId).maybeSingle()
  if (error != null) throw new Error(`inquiry: ${error.message}`)
  if (row == null || !isReadyTrip(row)) return null

  const amount = confirmedAmount(row)
  const current = amount != null ? null : await currentOffer(db, inquiryId)
  const suggestion = amount ?? suggestAmount({
    previous: savedAmount(row),
    offer:    current == null ? null : {
      clientCents: current.option.price_cents, guideCents: current.option.guide_price_cents, currency: code(current.option.currency),
    },
    deposit:  row.deposit_amount_cents == null || row.deposit_currency == null ? null
      : { cents: row.deposit_amount_cents, currency: code(row.deposit_currency) },
    deal:     { total: row.internal_deal_total_eur, commission: row.internal_commission_eur, currency: code(row.deal_currency) },
  })
  return {
    inquiryId,
    assignmentNo:  row.guide_assignment_no,
    guide:         row.guide == null ? null : { id: row.guide.id, name: row.guide.full_name, hasAccount: row.guide.user_id != null },
    dates:         confirmedDates(row),
    noDates:       hasNoDatesException(row),
    askedDates:    askedDatesText(row.requested_dates),
    datesPrefill:  prefillDates(row.requested_dates),
    amount,
    // A currency the form does not offer cannot be suggested.
    amountPrefill: suggestion != null && isDepositCurrency(suggestion.currency) ? suggestion : null,
    missing:       missingFor(row),
  }
}
