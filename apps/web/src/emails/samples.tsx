/**
 * Every FA e-mail with invented example data (FA-7.19): the source of the previews in the panel
 * and of the exported files in docs/design/email-2026-12/. No real client appears here.
 */
import type { ReactElement } from 'react'
import { letterText, textToHtml } from '@fa/core/channels/email-letter'
import { afterTripText } from '@fa/core/inquiries/after-trip'
import type { EmailSampleCase } from '@fa/db/shared/email-templates/preview'
import { DEFAULT_EMAIL_TEMPLATES, type EmailTemplateKey, type EmailTemplateTexts } from '@fa/db/shared/email-templates/templates'
import { BookingConfirmedGuideEmail, bookingConfirmedGuideSubject, bookingConfirmedGuideText } from './booking-confirmed-guide'
import { DepositConfirmedAnglerEmail, depositConfirmedAnglerSubject, depositConfirmedAnglerText } from './deposit-confirmed-angler'
import { OfferRequestedFaEmail, offerRequestedFaSubject, offerRequestedFaText } from './offer-requested-fa'
import { DepositConfirmedFaEmail, depositConfirmedFaSubject, depositConfirmedFaText } from './deposit-confirmed-fa'
import { DepositLinkAnglerEmail, depositLinkAnglerSubject, depositLinkAnglerText } from './deposit-link-angler'
import { InquiryReceivedAnglerEmail, inquiryReceivedAnglerSubject, inquiryReceivedAnglerText } from './inquiry-received-angler'
import { InquiryReceivedFaEmail, inquiryReceivedFaSubject, inquiryReceivedFaText } from './inquiry-received-fa'
import { OfferSlaFaEmail, offerSlaFaSubject, offerSlaFaText } from './offer-sla-fa'
import { PASSWORD_RESET_SUBJECT, PasswordResetEmail, passwordResetText } from './password-reset'

export interface BuiltMail {
  subject: string
  react: ReactElement
  text: string
}

export type SampleCase = EmailSampleCase

const SAMPLE_ID = '754803b6-4e2b-4c1d-9f0a-1234567890ab'
const SAMPLE_ADMIN = 'https://www.fjordanglers.com/admin/inquiries'

const CASE: Record<SampleCase, { country: string | null; tripTitle: string; dates: string[] }> = {
  iceland: { country: 'Iceland', tripTitle: 'Iceland multi-day fly fishing', dates: ['2027-08-12', '2027-08-13', '2027-08-14', '2027-08-15'] },
  'new-zealand': { country: 'New Zealand', tripTitle: 'South Island backcountry trout', dates: ['2027-01-18', '2027-01-19', '2027-01-20'] },
  'no-country': { country: null, tripTitle: 'Guided fly fishing trip', dates: [] },
}

/** A plain reply as it leaves the reply box; textToHtml() escapes everything that was typed. */
function Letter({ body, assetBase }: { body: string; assetBase?: string }) {
  return <div dangerouslySetInnerHTML={{ __html: textToHtml(body, { assetBase }) }} />
}

/** One of the client mails whose texts are edited in the panel, with example data. */
export function buildClientSample(key: EmailTemplateKey, texts: EmailTemplateTexts, sample: SampleCase, assetBase?: string): BuiltMail {
  const { country, tripTitle, dates } = CASE[sample]
  const common = { anglerName: 'William Carter', tripTitle, tripCountry: country, requestedDates: dates, partySize: 2, inquiryId: SAMPLE_ID, texts, assetBase }
  if (key === 'after_trip_message') {
    const body = afterTripText(texts, { client: common.anglerName, guide: 'Jon' })
    return { subject: `Re: ${tripTitle}`, react: <Letter body={body} assetBase={assetBase} />, text: letterText(body) }
  }
  if (key === 'inquiry_received_angler') {
    const props = { ...common, replyByDate: 'Wednesday, 23 December' }
    return { subject: inquiryReceivedAnglerSubject(props), react: <InquiryReceivedAnglerEmail {...props} />, text: inquiryReceivedAnglerText(props) }
  }
  if (key === 'deposit_link_angler') {
    const props = { ...common, guideName: 'Jon', depositAmountEur: 700, checkoutUrl: 'https://checkout.stripe.com/c/pay/example' }
    return { subject: depositLinkAnglerSubject(props), react: <DepositLinkAnglerEmail {...props} />, text: depositLinkAnglerText(props) }
  }
  const props = { ...common, guideName: 'Jon', depositAmountEur: 700 }
  return { subject: depositConfirmedAnglerSubject(props), react: <DepositConfirmedAnglerEmail {...props} />, text: depositConfirmedAnglerText(props) }
}

/** Every mail FA sends, by a short file-safe name. */
export function buildAllSamples(assetBase?: string): Array<{ name: string } & BuiltMail> {
  const client = (name: string, key: EmailTemplateKey, sample: SampleCase) => ({ name, ...buildClientSample(key, DEFAULT_EMAIL_TEMPLATES[key], sample, assetBase) })
  const team = { anglerName: 'William Carter', anglerEmail: 'william@example.com', tripTitle: CASE.iceland.tripTitle, partySize: 2, inquiryId: SAMPLE_ID, assetBase }
  const inquiryFa = { ...team, requestedDates: CASE.iceland.dates, message: 'Two of us, both comfortable wading. We would love a couple of days on sea trout if the timing works.', selectedOption: null, dashboardUrl: `${SAMPLE_ADMIN}/${SAMPLE_ID}` }
  const depositFa = { ...team, requestedDates: CASE.iceland.dates, depositAmountEur: 700, stripeSessionId: 'cs_test_a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0', adminUrl: `${SAMPLE_ADMIN}/${SAMPLE_ID}` }
  const sla = {
    rows: [
      { name: 'William Carter', country: 'Iceland', status: 'New', hours: 97, adminUrl: `${SAMPLE_ADMIN}/1` },
      { name: 'Anna Berg', country: 'New Zealand', status: 'In conversation', hours: 74, adminUrl: `${SAMPLE_ADMIN}/2` },
      { name: 'Tom Hale', country: 'Chile', status: 'New', hours: 51, adminUrl: `${SAMPLE_ADMIN}/3` },
    ],
    listUrl: SAMPLE_ADMIN,
    assetBase,
  }
  const offerFa = { client: 'William Carter', country: 'Iceland', deadline: '2026-12-29', cardUrl: `${SAMPLE_ADMIN}/${SAMPLE_ID}`, assetBase }
  const guide = { guideName: 'Jon', tripTitle: CASE.iceland.tripTitle, anglerName: 'William Carter', anglerCountry: 'United Kingdom', requestedDates: CASE.iceland.dates, partySize: 2, inquiryId: SAMPLE_ID, assetBase }
  const reset = { resetUrl: 'https://www.fjordanglers.com/reset-password?token=example', assetBase }
  return [
    client('inquiry-received-client-iceland', 'inquiry_received_angler', 'iceland'),
    client('inquiry-received-client-new-zealand', 'inquiry_received_angler', 'new-zealand'),
    client('inquiry-received-client-no-country', 'inquiry_received_angler', 'no-country'),
    client('deposit-link-client', 'deposit_link_angler', 'iceland'),
    client('deposit-confirmed-client', 'deposit_confirmed_angler', 'iceland'),
    client('after-trip-client', 'after_trip_message', 'iceland'),
    { name: 'password-reset', subject: PASSWORD_RESET_SUBJECT, react: <PasswordResetEmail {...reset} />, text: passwordResetText(reset) },
    { name: 'booking-confirmed-guide', subject: bookingConfirmedGuideSubject(guide), react: <BookingConfirmedGuideEmail {...guide} />, text: bookingConfirmedGuideText(guide) },
    { name: 'team-inquiry', subject: inquiryReceivedFaSubject(inquiryFa), react: <InquiryReceivedFaEmail {...inquiryFa} />, text: inquiryReceivedFaText(inquiryFa) },
    { name: 'team-deposit', subject: depositConfirmedFaSubject(depositFa), react: <DepositConfirmedFaEmail {...depositFa} />, text: depositConfirmedFaText(depositFa) },
    { name: 'team-offer', subject: offerRequestedFaSubject(offerFa), react: <OfferRequestedFaEmail {...offerFa} />, text: offerRequestedFaText(offerFa) },
    { name: 'team-sla', subject: offerSlaFaSubject(sla), react: <OfferSlaFaEmail {...sla} />, text: offerSlaFaText(sla) },
  ]
}
