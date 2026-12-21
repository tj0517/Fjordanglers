import { inquiryRef } from '@fa/core/inquiries/ref'
import type { EmailTemplateTexts } from '@fa/db/shared/email-templates/templates'
import { SITE_URL } from '@fa/db/shared/site'
import { ClientMail, clientMailSubject, clientMailText, firstNameOf, heroFor, knownCountry, type ClientMailView } from './client-mail'
import { formatTripDates, formatTripWindow } from './dates'
import { eur } from './format'

export interface DepositConfirmedAnglerEmailProps {
  anglerName: string
  tripTitle: string
  tripCountry: string | null
  guideName?: string | null
  requestedDates: string[]   // YYYY-MM-DD[]
  partySize: number
  depositAmountEur: number
  inquiryId: string
  texts: EmailTemplateTexts
  assetBase?: string
}

function viewOf(props: DepositConfirmedAnglerEmailProps): ClientMailView {
  const ref = inquiryRef(props.inquiryId)
  const country = knownCountry(props.tripCountry)
  return {
    values: {
      firstName: firstNameOf(props.anglerName),
      tripTitle: props.tripTitle,
      guideName: props.guideName,
      dates: formatTripWindow(props.requestedDates),
      ref,
      country,
    },
    label: { text: 'Confirmed', tag: true },
    hero: heroFor(country, props.assetBase ?? SITE_URL),
    ticket: {
      tag: 'Your booking',
      refLabel: ref,
      title: props.tripTitle,
      tiles: [
        { label: 'Dates', value: formatTripDates(props.requestedDates) || 'To be confirmed' },
        { label: 'Deposit paid', value: eur(props.depositAmountEur) },
      ],
      row: { label: 'Remaining balance', value: 'paid directly to the guide' },
    },
    ctaHref: null,
  }
}

export function DepositConfirmedAnglerEmail(props: DepositConfirmedAnglerEmailProps) {
  return <ClientMail texts={props.texts} view={viewOf(props)} assetBase={props.assetBase} />
}

export function depositConfirmedAnglerSubject(props: DepositConfirmedAnglerEmailProps): string {
  return clientMailSubject('deposit_confirmed_angler', props.texts, viewOf(props).values)
}

export function depositConfirmedAnglerText(props: DepositConfirmedAnglerEmailProps): string {
  return clientMailText(props.texts, viewOf(props))
}
