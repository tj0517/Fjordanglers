/**
 * The three e-mails to a client whose texts are edited in the panel (FA-7.19) share one build:
 * photo, label, heading, text, the ticket card, a button or the steps, closing text, signature.
 * Each mail says what goes into those places (`ClientMailView`); this file draws it — as HTML and
 * as plain text — from the same filled texts.
 *
 * Texts come from `email_templates` or from the copy in code; both are plain text. Every value is
 * rendered as text, never as HTML.
 */

import { COUNTRIES, type Country } from '@fa/db/shared/countries'
import { SITE_URL } from '@fa/db/shared/site'
import { DEFAULT_EMAIL_TEMPLATES, splitBody, type EmailTemplateKey, type EmailTemplateTexts } from '@fa/db/shared/email-templates/templates'
import { fillLine, fillParagraphs, fillText, type EmailVariableValues } from '@fa/db/shared/email-templates/variables'
import { oneLine } from './format'
import {
  CardSection,
  EmailLayout,
  Eyebrow,
  FilledParagraphs,
  GrainSteps,
  MainButton,
  Signature,
  TicketCard,
  Title,
  type EmailHero,
  type TicketCardProps,
} from './_shared'

// ─── What a client's name and country give a mail ─────────────────────────────

/** The greeting uses the first word of what the client typed as their name. */
export function firstNameOf(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? ''
}

/** `inquiries.trip_country` as a country the site knows, or null ("Other", empty, anything else). */
export function knownCountry(value: string | null | undefined): Country | null {
  const wanted = (value ?? '').trim().toLowerCase()
  return COUNTRIES.find(country => country.toLowerCase() === wanted) ?? null
}

/** The countries with a header photo: apps/web/public/brand/email/email-hero-<slug>-v2.jpg. */
const HERO_SLUG: Partial<Record<Country, string>> = {
  Iceland: 'iceland',
  'New Zealand': 'new-zealand',
  Chile: 'chile',
  Argentina: 'argentina',
  Norway: 'norway',
}

/** The header photo of a country. Null for a country without one: same layout, no photo. */
export function heroFor(country: Country | null, assetBase: string = SITE_URL): EmailHero | null {
  const slug = country != null ? HERO_SLUG[country] : undefined
  return slug != null ? { src: `${assetBase}/brand/email/email-hero-${slug}-v2.jpg`, alt: country ?? '' } : null
}

// ─── One mail ─────────────────────────────────────────────────────────────────

export interface ClientMailView {
  /** What the variables of the texts stand for in this mail. */
  values: EmailVariableValues
  /** Top right, beside the logo. */
  label: { text: string; tag?: boolean } | null
  hero: EmailHero | null
  ticket: TicketCardProps
  /** Where the button leads. Its label is a text of the mail. */
  ctaHref: string | null
}

/** The subject of a mail: its own text, the copy in code if that fills to nothing, never empty. */
export function clientMailSubject(key: EmailTemplateKey, texts: EmailTemplateTexts, values: EmailVariableValues): string {
  const own = fillLine(texts.subject, values)
  const subject = own !== '' ? own : fillLine(DEFAULT_EMAIL_TEMPLATES[key].subject, values)
  return oneLine(subject !== '' ? subject : 'Your trip with FjordAnglers')
}

function filledSteps(texts: EmailTemplateTexts, values: EmailVariableValues) {
  if (texts.steps == null) return null
  const items = texts.steps.items
    .map(item => ({ title: fillLine(item.title, values), text: fillLine(item.text, values) }))
    .filter(item => item.title !== '' || item.text !== '')
  if (items.length === 0) return null
  return { eyebrow: fillLine(texts.steps.eyebrow, values), title: fillLine(texts.steps.title, values), items }
}

export function ClientMail({ texts, view, assetBase = SITE_URL }: { texts: EmailTemplateTexts; view: ClientMailView; assetBase?: string }) {
  const { values } = view
  const { intro, outro } = splitBody(texts.body)
  const heading = fillLine(texts.heading, values)
  const eyebrow = fillLine(texts.eyebrow, values)
  const preheader = fillLine(texts.preheader, values)
  const steps = filledSteps(texts, values)
  const closing = fillParagraphs(outro, values)
  const signature = fillText(texts.signature, values)
  const ctaLabel = texts.ctaLabel != null ? fillLine(texts.ctaLabel, values) : ''
  const hasClosing = closing.length > 0 || signature.trim() !== ''

  return (
    <EmailLayout preview={preheader !== '' ? preheader : heading} label={view.label} hero={view.hero} assetBase={assetBase}>
      <CardSection padding={steps == null && hasClosing ? '36px 40px 26px' : '36px 40px 40px'}>
        {eyebrow !== '' && <Eyebrow>{eyebrow}</Eyebrow>}
        <Title>{heading}</Title>
        <FilledParagraphs paragraphs={fillParagraphs(intro, values)} />
        <TicketCard {...view.ticket} />
        {view.ctaHref != null && ctaLabel !== '' && (
          <div style={{ marginTop: '24px' }}>
            <MainButton href={view.ctaHref}>{ctaLabel}</MainButton>
          </div>
        )}
      </CardSection>
      {steps != null && <GrainSteps steps={steps} assetBase={assetBase} />}
      {hasClosing && (
        <CardSection padding={steps == null ? '0 40px 36px' : '30px 40px 36px'}>
          <FilledParagraphs paragraphs={closing} lastFlush />
          <Signature text={signature} />
        </CardSection>
      )}
    </EmailLayout>
  )
}

/** The same mail as plain text: every label on its own line, nothing glued together. */
export function clientMailText(texts: EmailTemplateTexts, view: ClientMailView): string {
  const { values, ticket } = view
  const { intro, outro } = splitBody(texts.body)
  const paragraphs = (text: string) => fillParagraphs(text, values).map(parts => parts.map(part => part.text).join(''))
  const blocks: string[] = []

  blocks.push(fillLine(texts.heading, values))
  blocks.push(...paragraphs(intro))

  blocks.push([
    ticket.refLabel != null ? `${ticket.tag} · ${ticket.refLabel}` : ticket.tag,
    ticket.title,
    ...ticket.tiles.map(tile => `${tile.label}: ${tile.value}`),
    ...(ticket.row != null ? [`${ticket.row.label}: ${ticket.row.value}`] : []),
  ].join('\n'))

  const ctaLabel = texts.ctaLabel != null ? fillLine(texts.ctaLabel, values) : ''
  if (view.ctaHref != null && ctaLabel !== '') blocks.push(`${ctaLabel}:\n${view.ctaHref}`)

  const steps = filledSteps(texts, values)
  if (steps != null) {
    blocks.push([steps.title, ...steps.items.map((item, i) => `${i + 1}. ${[item.title, item.text].filter(Boolean).join(' ')}`)].join('\n'))
  }

  blocks.push(...paragraphs(outro))

  const signature = fillText(texts.signature, values).split('\n').map(line => line.trim()).filter(line => line !== '')
  if (signature.length > 0) blocks.push(signature.join('\n'))

  blocks.push(CLIENT_TEXT_FOOTER)
  return blocks.filter(block => block !== '').join('\n\n')
}

export const CLIENT_TEXT_FOOTER = `FjordAnglers · Boutique fly fishing with local guides\n${SITE_URL}`
