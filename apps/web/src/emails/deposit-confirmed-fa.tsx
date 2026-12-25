import { inquiryRef } from '@fa/core/inquiries/ref'
import { Strong, TeamLayout, TeamNote, color, font } from './_shared'
import { formatTripDates } from './dates'
import { eur, oneLine } from './format'

export interface DepositConfirmedFaEmailProps {
  anglerName: string
  anglerEmail: string
  tripTitle: string
  requestedDates: string[] | null   // YYYY-MM-DD[]
  /** null: the client has not said yet. */
  partySize: number | null
  depositAmountEur: number
  stripeSessionId: string
  inquiryId: string
  /** The inquiry in the admin panel — built by the sender from `inquiryId`. */
  adminUrl: string
  assetBase?: string
}

/** "[Deposit] Iceland multi-day · William · €300.00" */
export function depositConfirmedFaSubject(props: DepositConfirmedFaEmailProps): string {
  const parts = [props.tripTitle, props.anglerName, eur(props.depositAmountEur)]
  return oneLine(`[Deposit] ${parts.map(part => part.trim()).filter(part => part !== '').join(' · ')}`)
}

const NEXT_STEP = 'send guide confirmation with trip details (no financial info).'

function datesOf(props: DepositConfirmedFaEmailProps): string {
  return formatTripDates(props.requestedDates ?? []) || 'To be confirmed'
}

const anglersOf = (props: DepositConfirmedFaEmailProps) => (props.partySize == null ? 'To be confirmed' : String(props.partySize))

export function DepositConfirmedFaEmail(props: DepositConfirmedFaEmailProps) {
  return (
    <TeamLayout
      preview={`${eur(props.depositAmountEur)} deposit paid for ${props.tripTitle}. The booking is confirmed.`}
      tag="Deposit received"
      tagTone="info"
      title={`${props.anglerName} · ${props.tripTitle}`}
      meta={
        <>
          <Strong>{props.anglerEmail}</Strong> · Ref <Strong>{inquiryRef(props.inquiryId)}</Strong>
        </>
      }
      tiles={[
        { label: 'Deposit', value: eur(props.depositAmountEur) },
        { label: 'Dates', value: datesOf(props) },
        { label: 'Anglers', value: anglersOf(props) },
      ]}
      adminUrl={props.adminUrl}
      assetBase={props.assetBase}
    >
      <TeamNote label="Next step:">{NEXT_STEP}</TeamNote>
      <p style={{ margin: '14px 0 0', fontFamily: font.body, fontSize: '13px', lineHeight: '19px', color: color.meta, wordBreak: 'break-all' }}>
        Stripe session: {props.stripeSessionId}
      </p>
    </TeamLayout>
  )
}

export function depositConfirmedFaText(props: DepositConfirmedFaEmailProps): string {
  return [
    [`Deposit received · ${inquiryRef(props.inquiryId)}`, `${props.anglerName} · ${props.tripTitle}`, props.anglerEmail].join('\n'),
    [`Deposit: ${eur(props.depositAmountEur)}`, `Dates: ${datesOf(props)}`, `Anglers: ${anglersOf(props)}`, `Stripe session: ${props.stripeSessionId}`].join('\n'),
    `Next step: ${NEXT_STEP}`,
    `Open in admin:\n${props.adminUrl}`,
  ].join('\n\n')
}
