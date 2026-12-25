/**
 * Every FA e-mail renders on the new layout, with a plain-text part (FA-7.19).
 */
import { describe, expect, it } from 'vitest'
import { render } from '@react-email/components'
import { DEFAULT_EMAIL_TEMPLATES } from '@fa/db/shared/email-templates/templates'
import { BookingConfirmedGuideEmail, bookingConfirmedGuideSubject, bookingConfirmedGuideText } from './booking-confirmed-guide'
import { DepositConfirmedAnglerEmail, depositConfirmedAnglerSubject, depositConfirmedAnglerText } from './deposit-confirmed-angler'
import { OfferRequestedFaEmail, offerRequestedFaSubject, offerRequestedFaText } from './offer-requested-fa'
import { DepositConfirmedFaEmail, depositConfirmedFaSubject, depositConfirmedFaText } from './deposit-confirmed-fa'
import { DepositLinkAnglerEmail, depositLinkAnglerSubject, depositLinkAnglerText } from './deposit-link-angler'
import { InquiryReceivedAnglerEmail, inquiryReceivedAnglerSubject, inquiryReceivedAnglerText, type InquiryReceivedAnglerEmailProps } from './inquiry-received-angler'
import { InquiryReceivedFaEmail, inquiryReceivedFaSubject, inquiryReceivedFaText } from './inquiry-received-fa'
import { OfferSlaFaEmail, offerSlaFaSubject, offerSlaFaText } from './offer-sla-fa'
import { PasswordResetEmail, passwordResetText } from './password-reset'

const INQUIRY_ID = '754803b6-4e2b-4c1d-9f0a-1234567890ab'
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

/** Text a reader sees: tags and the comment markers React puts between text pieces removed. */
function visible(html: string): string {
  return html.replace(/<!--.*?-->/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ')
}

/** What every mail must be: new palette, logo as an image, no flex or grid, no old look, no full UUID in sight. */
function expectNewLook(html: string) {
  expect(html).toContain('#F3EDE4')
  expect(html).toMatch(/<img[^>]+\/brand\/(dark|white)-logo\.png/)
  expect(html).not.toMatch(/display:\s*(flex|grid)/)
  expect(html).not.toMatch(/F8FAF[B]/)
  expect(html).not.toMatch(/across[ ]Scandinavia/)
  expect(visible(html)).not.toMatch(UUID_RE)
}

function expectPlainText(text: string) {
  expect(text.trim().length).toBeGreaterThan(40)
  expect(text).not.toMatch(/<[a-z/]/i)
  expect(text).not.toMatch(/[{}]/)
  expect(text).not.toMatch(UUID_RE)
}

const inquiry = (over: Partial<InquiryReceivedAnglerEmailProps> = {}): InquiryReceivedAnglerEmailProps => ({
  anglerName: 'William Example',
  tripTitle: 'Multi-day fly fishing',
  tripCountry: 'Iceland',
  requestedDates: ['2027-08-12', '2027-08-13', '2027-08-14'],
  partySize: 2,
  inquiryId: INQUIRY_ID,
  replyByDate: 'Wednesday, 23 December',
  texts: DEFAULT_EMAIL_TEMPLATES.inquiry_received_angler,
  ...over,
})

describe('inquiry received — client', () => {
  it('Iceland: photo of Iceland, the country named, ticket with the short number, three steps, signed', async () => {
    const props = inquiry()
    const html = await render(<InquiryReceivedAnglerEmail {...props} />)
    expectNewLook(html)
    expect(html).toContain('/brand/email/email-hero-iceland-v2.jpg')
    expect(html).toContain('email-grain-steps.jpg')
    expect(html).toContain('bgcolor="#0A2E4D"')
    const seen = visible(html)
    expect(seen).toContain('Thanks, William. Your Iceland trip is in good hands.')
    expect(seen).toContain('Ref FA-7548')
    expect(seen).toContain('12–14 August 2027')
    expect(seen).toContain('by Wednesday, 23 December')
    expect(seen).toContain('Tymon')
    expect(inquiryReceivedAnglerSubject(props)).toBe('Iceland, 12–14 August 2027: your inquiry is with us')
    const text = inquiryReceivedAnglerText(props)
    expectPlainText(text)
    expect(text).toContain('Thanks, William. Your Iceland trip is in good hands.')
    expect(text).toContain('Your request · FA-7548')
    expect(text).toContain('1. ')
  })

  it('New Zealand: its own photo and name', async () => {
    const props = inquiry({ tripCountry: 'New Zealand' })
    const html = await render(<InquiryReceivedAnglerEmail {...props} />)
    expect(html).toContain('/brand/email/email-hero-new-zealand-v2.jpg')
    expect(html).not.toContain('email-hero-iceland')
    expect(visible(html)).toContain('Your New Zealand trip is in good hands.')
    expect(visible(html)).not.toContain('Iceland trip')
  })

  it.each([['Other'], [null], ['Atlantis'], ['']])('unknown country %j: same layout, no photo, no place named', async country => {
    const props = inquiry({ tripCountry: country })
    const html = await render(<InquiryReceivedAnglerEmail {...props} />)
    expectNewLook(html)
    expect(html).not.toContain('email-hero-')
    const seen = visible(html)
    expect(seen).toContain('Thanks, William. Your trip is in good hands.')
    expect(seen).toContain("I've passed your request to our guides. You'll hear back")
    expect(seen).not.toMatch(/Other|Atlantis|\bin \./)
    expect(inquiryReceivedAnglerSubject(props)).toBe('12–14 August 2027: your inquiry is with us')
    expectPlainText(inquiryReceivedAnglerText(props))
  })

  it('a country the site knows but has no photo for is named, without a photo', async () => {
    const html = await render(<InquiryReceivedAnglerEmail {...inquiry({ tripCountry: 'Sweden' })} />)
    expect(html).not.toContain('email-hero-')
    expect(visible(html)).toContain('Your Sweden trip is in good hands.')
  })

  it('no name and no dates still reads well', async () => {
    const props = inquiry({ anglerName: '  ', requestedDates: [], tripCountry: null })
    const seen = visible(await render(<InquiryReceivedAnglerEmail {...props} />))
    expect(seen).toContain('Thanks. Your trip is in good hands.')
    expect(seen).toContain('Not specified')
    expect(inquiryReceivedAnglerSubject(props)).toBe('Your inquiry is with us')
  })

  it('a name or a trip title is text, never markup', async () => {
    const html = await render(<InquiryReceivedAnglerEmail {...inquiry({ anglerName: '<script>alert(1)</script> X', tripTitle: '<b>Trip</b>' })} />)
    expect(html).not.toContain('<script>alert(1)')
    expect(html).not.toContain('<b>Trip</b>')
  })
})

describe('deposit link — client', () => {
  const props = {
    anglerName: 'William Example', tripTitle: 'Multi-day fly fishing', tripCountry: 'Iceland', requestedDates: ['2027-08-12'],
    partySize: 2, depositAmountEur: 700, checkoutUrl: 'https://checkout.example.test/c/pay_1', inquiryId: INQUIRY_ID,
    texts: DEFAULT_EMAIL_TEMPLATES.deposit_link_angler,
  }
  it('renders with the amount and one button to the checkout', async () => {
    const html = await render(<DepositLinkAnglerEmail {...props} />)
    expectNewLook(html)
    expect(html).toContain('href="https://checkout.example.test/c/pay_1"')
    const seen = visible(html)
    expect(seen).toContain('Secure your booking, William.')
    expect(seen).toContain('€700.00')
    expect(seen).toContain('Pay the deposit')
    expect(seen).not.toMatch(/\d+% /)
    expect(depositLinkAnglerSubject(props)).toBe('Secure your booking for Multi-day fly fishing')
    const text = depositLinkAnglerText(props)
    expectPlainText(text)
    expect(text).toContain('Pay the deposit:\nhttps://checkout.example.test/c/pay_1')
  })
})

describe('deposit confirmed — client', () => {
  const props = {
    anglerName: 'William Example', tripTitle: 'Multi-day fly fishing', tripCountry: 'New Zealand', requestedDates: ['2027-01-12'],
    partySize: 2, depositAmountEur: 700, inquiryId: INQUIRY_ID, texts: DEFAULT_EMAIL_TEMPLATES.deposit_confirmed_angler,
  }
  it('renders with the Confirmed tag, the country photo and the steps', async () => {
    const html = await render(<DepositConfirmedAnglerEmail {...props} />)
    expectNewLook(html)
    expect(html).toContain('email-hero-new-zealand-v2.jpg')
    const seen = visible(html)
    expect(seen).toContain('Confirmed')
    expect(seen).toContain('Your booking is confirmed, William.')
    expect(seen).toContain('€700.00')
    expect(depositConfirmedAnglerSubject(props)).toBe('Booking confirmed — Multi-day fly fishing')
    expectPlainText(depositConfirmedAnglerText(props))
  })
})

describe('password reset', () => {
  it('renders with one button and no reference', async () => {
    const html = await render(<PasswordResetEmail resetUrl="https://example.test/reset?t=1" />)
    expectNewLook(html)
    expect(html).toContain('href="https://example.test/reset?t=1"')
    expect(visible(html)).toContain('Reset your password')
    expect(visible(html)).not.toContain('Ref FA-')
    expectPlainText(passwordResetText({ resetUrl: 'https://example.test/reset?t=1' }))
  })
})

describe('booking confirmed — guide', () => {
  const props = {
    guideName: 'Guide Example', tripTitle: 'Multi-day fly fishing', anglerName: 'William Example', anglerCountry: 'United Kingdom',
    requestedDates: ['2027-08-12', '2027-08-13'], partySize: 2, inquiryId: INQUIRY_ID,
  }
  it('renders with the ticket and no money', async () => {
    const html = await render(<BookingConfirmedGuideEmail {...props} />)
    expectNewLook(html)
    const seen = visible(html)
    expect(seen).toContain('Hi Guide Example, a booking for Multi-day fly fishing has been confirmed.')
    expect(seen).toContain('William Example (United Kingdom)')
    expect(seen).toContain('Ref FA-7548')
    expect(seen).not.toContain('€')
    expect(bookingConfirmedGuideSubject(props)).toBe('New booking confirmed — William Example · 12–13 August 2027')
    expectPlainText(bookingConfirmedGuideText(props))
  })
})

/** Team mails: navy TEAM bar, a type tag, three tiles, one button into the admin. */
function expectTeamMail(html: string, tag: string, adminUrl: string, tiles = 3) {
  expectNewLook(html)
  const seen = visible(html)
  expect(seen).toContain('TEAM')
  expect(seen).toContain(tag)
  expect(seen).toContain('Open in admin')
  expect(html).toContain(`href="${adminUrl}"`)
  expect(html.match(/class="fa-stack"/g)).toHaveLength(tiles)
}

describe('team mails', () => {
  it('new inquiry', async () => {
    const props = {
      anglerName: 'William Example', anglerEmail: 'william@example.test', tripTitle: 'Multi-day fly fishing', requestedDates: ['2027-08-12'],
      partySize: 2, message: 'Two of us.\n<i>Second line</i>', selectedOption: null, inquiryId: INQUIRY_ID,
      dashboardUrl: `https://example.test/admin/inquiries/${INQUIRY_ID}`,
    }
    const html = await render(<InquiryReceivedFaEmail {...props} />)
    expectTeamMail(html, 'New inquiry', props.dashboardUrl)
    expect(html).not.toContain('<i>Second line</i>')
    expect(visible(html)).toContain('FA-7548')
    expect(inquiryReceivedFaSubject(props)).toBe('[Inquiry] Multi-day fly fishing · William Example · 2 anglers · 12 August 2027')
    expect(inquiryReceivedFaSubject({ ...props, tripTitle: 'A\r\nBcc: x@example.test' })).not.toMatch(/[\r\n]/)
    expectPlainText(inquiryReceivedFaText(props).replace(props.dashboardUrl, '').replace('<i>Second line</i>', ''))
  })

  it('an offer to prepare (FA-A.42): the client, the country, the deadline and the card; a name is text, not HTML', async () => {
    const props = { client: 'Anna <b>Example</b>', country: 'Iceland', deadline: '2026-12-29', cardUrl: `https://panel.example.test/inquiries/${INQUIRY_ID}?tab=offer` }
    const html = await render(<OfferRequestedFaEmail {...props} />)
    expectTeamMail(html, 'Offer to prepare', props.cardUrl, 2)
    expect(html).not.toContain('<b>Example</b>')
    for (const text of ['Iceland', '29 Dec 2026']) expect(visible(html)).toContain(text)
    expect(offerRequestedFaSubject({ ...props, client: 'Anna Example' })).toBe('[Offer] Anna Example · Iceland · due 29 Dec 2026')
    expect(offerRequestedFaSubject({ ...props, client: 'A\r\nBcc: x@example.test', country: null })).not.toMatch(/[\r\n]/)
    expectPlainText(offerRequestedFaText({ ...props, client: 'Anna Example' }).replace(props.cardUrl, ''))
  })

  it('deposit received', async () => {
    const props = {
      anglerName: 'William Example', anglerEmail: 'william@example.test', tripTitle: 'Multi-day fly fishing', requestedDates: null,
      partySize: 2, depositAmountEur: 700, stripeSessionId: 'cs_test_abc', inquiryId: INQUIRY_ID,
      adminUrl: `https://example.test/admin/inquiries/${INQUIRY_ID}`,
    }
    const html = await render(<DepositConfirmedFaEmail {...props} />)
    expectTeamMail(html, 'Deposit received', props.adminUrl)
    expect(visible(html)).toContain('cs_test_abc')
    expect(depositConfirmedFaSubject(props)).toBe('[Deposit] Multi-day fly fishing · William Example · €700.00')
    expectPlainText(depositConfirmedFaText(props).replace(props.adminUrl, ''))

    // FA-A.37: a client from Instagram may not have said how many come; 1 would be a guess.
    const unknown = { ...props, partySize: null }
    expect(visible(await render(<DepositConfirmedFaEmail {...unknown} />))).toMatch(/Anglers\s+To be confirmed/)
    expect(depositConfirmedFaText(unknown)).toContain('Anglers: To be confirmed')
  })

  it('offer SLA', async () => {
    const props = {
      rows: [
        { name: 'William Example', country: 'Iceland', status: 'New', hours: 96, adminUrl: 'https://example.test/admin/inquiries/1' },
        { name: 'Anna Example', country: '—', status: 'In progress', hours: 50, adminUrl: 'https://example.test/admin/inquiries/2' },
      ],
      listUrl: 'https://example.test/admin/inquiries',
    }
    const html = await render(<OfferSlaFaEmail {...props} />)
    expectTeamMail(html, 'Offer SLA', props.listUrl)
    const seen = visible(html)
    expect(seen).toContain('96 h')
    expect(seen).toContain('Anna Example')
    expect(html).not.toMatch(/#DC2626|#EA580C/i)
    expect(offerSlaFaSubject(props)).toBe('[SLA] 2 inquiries without offer')
    expect(offerSlaFaSubject({ ...props, rows: props.rows.slice(0, 1) })).toBe('[SLA] 1 inquiry without offer')
    expectPlainText(offerSlaFaText(props))
  })
})
