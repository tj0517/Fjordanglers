import { inquiryRef } from '@fa/core/inquiries/ref'
import type { EmailTemplateTexts } from '@fa/db/shared/email-templates/templates'
import { ClientMail, clientMailSubject, clientMailText, firstNameOf, knownCountry, type ClientMailView } from './client-mail'
import { formatTripDates, formatTripWindow } from './dates'
import { eur } from './format'

export interface DepositLinkAnglerEmailProps {
  anglerName: string
  tripTitle: string
  tripCountry: string | null
  guideName?: string | null
  requestedDates: string[]   // YYYY-MM-DD[]
  partySize: number
  depositAmountEur: number   // e.g. 300
  checkoutUrl: string
  inquiryId: string
  texts: EmailTemplateTexts
  assetBase?: string
}

function viewOf(props: DepositLinkAnglerEmailProps): ClientMailView {
  const ref = inquiryRef(props.inquiryId)
  return {
    values: {
      firstName: firstNameOf(props.anglerName),
      tripTitle: props.tripTitle,
      guideName: props.guideName,
      dates: formatTripWindow(props.requestedDates),
      ref,
      country: knownCountry(props.tripCountry),
    },
    label: { text: `Ref ${ref}` },
    hero: null,
    ticket: {
      tag: 'Your booking',
      refLabel: ref,
      title: props.tripTitle,
      tiles: [
        { label: 'Dates', value: formatTripDates(props.requestedDates) || 'To be confirmed' },
        { label: 'Anglers', value: String(props.partySize) },
      ],
      row: { label: 'Deposit to secure your booking', value: eur(props.depositAmountEur) },
    },
    ctaHref: props.checkoutUrl,
  }
}

export function DepositLinkAnglerEmail(props: DepositLinkAnglerEmailProps) {
  return <ClientMail texts={props.texts} view={viewOf(props)} assetBase={props.assetBase} />
}

/** The subject when this mail starts the conversation; in a running one the sender uses "Re: " + the thread's subject. */
export function depositLinkAnglerSubject(props: DepositLinkAnglerEmailProps): string {
  return clientMailSubject('deposit_link_angler', props.texts, viewOf(props).values)
}

export function depositLinkAnglerText(props: DepositLinkAnglerEmailProps): string {
  return clientMailText(props.texts, viewOf(props))
}
