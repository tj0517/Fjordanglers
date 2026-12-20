import { inquiryRef } from '@fa/core/inquiries/ref'
import type { EmailTemplateTexts } from '@fa/db/shared/email-templates/templates'
import { SITE_URL } from '@fa/db/shared/site'
import { ClientMail, clientMailSubject, clientMailText, firstNameOf, heroFor, knownCountry, type ClientMailView } from './client-mail'
import { formatTripDates, formatTripWindow } from './dates'

export interface InquiryReceivedAnglerEmailProps {
  anglerName: string
  tripTitle: string
  /** `inquiries.trip_country`: decides the header photo and the country the texts name. */
  tripCountry: string | null
  requestedDates: string[]   // YYYY-MM-DD[]
  partySize: number
  inquiryId: string
  replyByDate: string        // e.g. "Tuesday, 15 September"
  /** The texts of this mail: the `email_templates` row, or the copy in code. */
  texts: EmailTemplateTexts
  assetBase?: string
}

function viewOf(props: InquiryReceivedAnglerEmailProps): ClientMailView {
  const ref = inquiryRef(props.inquiryId)
  const country = knownCountry(props.tripCountry)
  return {
    values: {
      firstName: firstNameOf(props.anglerName),
      tripTitle: props.tripTitle,
      replyBy: props.replyByDate,
      dates: formatTripWindow(props.requestedDates),
      ref,
      country,
    },
    label: { text: `Ref ${ref}` },
    hero: heroFor(country, props.assetBase ?? SITE_URL),
    ticket: {
      tag: 'Your request',
      refLabel: ref,
      title: props.tripTitle,
      tiles: [
        { label: 'Dates', value: formatTripDates(props.requestedDates) || 'Not specified' },
        { label: 'Anglers', value: String(props.partySize) },
      ],
      row: { label: 'Price and availability from Tymon', value: `by ${props.replyByDate}` },
    },
    ctaHref: null,
  }
}

export function InquiryReceivedAnglerEmail(props: InquiryReceivedAnglerEmailProps) {
  return <ClientMail texts={props.texts} view={viewOf(props)} assetBase={props.assetBase} />
}

export function inquiryReceivedAnglerSubject(props: InquiryReceivedAnglerEmailProps): string {
  return clientMailSubject('inquiry_received_angler', props.texts, viewOf(props).values)
}

export function inquiryReceivedAnglerText(props: InquiryReceivedAnglerEmailProps): string {
  return clientMailText(props.texts, viewOf(props))
}
