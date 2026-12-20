import { inquiryRef } from '@fa/core/inquiries/ref'
import { CardSection, EmailLayout, Eyebrow, Para, TicketCard, Title } from './_shared'
import { CLIENT_TEXT_FOOTER } from './client-mail'
import { formatTripDates, formatTripWindow } from './dates'
import { oneLine } from './format'

export interface BookingConfirmedGuideEmailProps {
  guideName: string
  tripTitle: string
  anglerName: string
  anglerCountry: string
  requestedDates: string[] | null   // YYYY-MM-DD[]
  partySize: number
  inquiryId: string
  assetBase?: string
}

const CONTACT = 'contact@fjordanglers.com'

function datesOf(props: BookingConfirmedGuideEmailProps): string {
  return formatTripDates(props.requestedDates ?? []) || 'To be confirmed'
}

function anglerOf(props: BookingConfirmedGuideEmailProps): string {
  const country = props.anglerCountry.trim()
  return country !== '' ? `${props.anglerName} (${country})` : props.anglerName
}

function greetingOf(props: BookingConfirmedGuideEmailProps): string {
  const name = props.guideName.trim()
  return name !== '' ? `Hi ${name},` : 'Hi,'
}

export function bookingConfirmedGuideSubject(props: BookingConfirmedGuideEmailProps): string {
  const dates = formatTripWindow(props.requestedDates ?? []) || 'dates to be confirmed'
  return oneLine(`New booking confirmed — ${props.anglerName} · ${dates}`)
}

/**
 * Sent to the guide when an angler's deposit is paid and the booking is confirmed.
 * NO financial details — the guide should not see deposit amounts or platform fees.
 */
export function BookingConfirmedGuideEmail(props: BookingConfirmedGuideEmailProps) {
  const ref = inquiryRef(props.inquiryId)
  return (
    <EmailLayout
      preview={`A booking for ${props.tripTitle} has been confirmed.`}
      label={{ text: `Ref ${ref}` }}
      assetBase={props.assetBase}
    >
      <CardSection>
        <Eyebrow>Booking confirmed</Eyebrow>
        <Title>New booking confirmed</Title>
        <Para>
          {greetingOf(props)} a booking for <strong>{props.tripTitle}</strong> has been confirmed.
          FjordAnglers will be in touch with further details.
        </Para>
        <TicketCard
          tag="New booking"
          refLabel={ref}
          title={props.tripTitle}
          tiles={[
            { label: 'Dates', value: datesOf(props) },
            { label: 'Anglers', value: String(props.partySize) },
          ]}
          row={{ label: 'Angler', value: anglerOf(props) }}
        />
        <div style={{ height: '18px', fontSize: 0, lineHeight: 0 }}>&nbsp;</div>
        <Para>
          Please keep these dates available. Our team will contact you shortly to coordinate
          logistics and share the angler&apos;s contact details.
        </Para>
        <Para last>Questions? Contact us at {CONTACT}.</Para>
      </CardSection>
    </EmailLayout>
  )
}

export function bookingConfirmedGuideText(props: BookingConfirmedGuideEmailProps): string {
  return [
    'New booking confirmed',
    `${greetingOf(props)} a booking for ${props.tripTitle} has been confirmed. FjordAnglers will be in touch with further details.`,
    [`New booking · ${inquiryRef(props.inquiryId)}`, props.tripTitle, `Dates: ${datesOf(props)}`, `Anglers: ${props.partySize}`, `Angler: ${anglerOf(props)}`].join('\n'),
    "Please keep these dates available. Our team will contact you shortly to coordinate logistics and share the angler's contact details.",
    `Questions? Contact us at ${CONTACT}.`,
    CLIENT_TEXT_FOOTER,
  ].join('\n\n')
}
