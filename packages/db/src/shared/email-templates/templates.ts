/**
 * The e-mails whose texts are edited in the panel (FA-7.19): which they are, what a text set holds,
 * the copy kept in code, and the rules of the editor.
 *
 * `DEFAULT_EMAIL_TEMPLATES` is the same copy the migration seeds into `email_templates`
 * (`20261220120000_fa_7_19_email_templates.sql`, `20261226100000_fa_a38_client_handling.sql`; a test compares the two). The sender falls back to
 * it when a row is missing or cannot be read — a mail never waits for the CMS.
 *
 * Pure: zod only — the site renders with it, the panel checks a form with it before saving.
 */
import { z } from 'zod'
import { type EmailVariable, variableProblem } from './variables'

export const EMAIL_TEMPLATE_KEYS = ['inquiry_received_angler', 'deposit_link_angler', 'deposit_confirmed_angler', 'after_trip_message'] as const
export type EmailTemplateKey = (typeof EMAIL_TEMPLATE_KEYS)[number]

export function isEmailTemplateKey(value: unknown): value is EmailTemplateKey {
  return typeof value === 'string' && (EMAIL_TEMPLATE_KEYS as readonly string[]).includes(value)
}

interface EmailStep {
  title: string
  text: string
}

export interface EmailSteps {
  eyebrow: string
  title: string
  items: EmailStep[]
}

/** The texts of one mail — the columns of an `email_templates` row. */
export interface EmailTemplateTexts {
  subject: string
  /** The line a mailbox shows next to the subject. */
  preheader: string
  /** The small label above the heading. */
  eyebrow: string
  heading: string
  /** Paragraphs split by an empty line; a line `---` splits the text above the card from the text at the end. */
  body: string
  steps: EmailSteps | null
  ctaLabel: string | null
  /** First line: the name; the lines after it: smaller, under the name. */
  signature: string
}

// ─── The copy kept in code ────────────────────────────────────────────────────

export const DEFAULT_EMAIL_TEMPLATES: Record<EmailTemplateKey, EmailTemplateTexts> = {
  inquiry_received_angler: {
    subject: '{country}, {dates}: your inquiry is with us',
    preheader: "You'll hear back from me with availability and a price by {replyBy}.",
    eyebrow: 'Inquiry received',
    heading: 'Thanks, {firstName}. Your {country} trip is in good hands.',
    body:
      "I've passed your request to our guides in {country}. You'll hear back from me with availability and a price by {replyBy}.\n" +
      '---\n' +
      "Anything you'd like the guide to know, like a species you're after or how much walking suits you? Just reply to this email.",
    steps: {
      eyebrow: 'How it works',
      title: 'What happens next',
      items: [
        { title: 'We check with the guide.', text: "Dates, waters and what's fishing best when you want to come." },
        { title: 'You get a plan and a price.', text: "Written by me, with the guide's name and the days laid out." },
        { title: 'You decide.', text: 'A deposit holds your dates. Nothing to pay until then.' },
      ],
    },
    ctaLabel: null,
    signature: 'Tymon\nFjordAnglers',
  },
  deposit_link_angler: {
    subject: 'Secure your booking for {tripTitle}',
    preheader: 'Availability is confirmed. Pay the deposit to secure your booking.',
    eyebrow: 'Availability confirmed',
    heading: 'Secure your booking, {firstName}.',
    body:
      "Great news: we've confirmed availability for {tripTitle}. To secure your booking, please pay the Booking & Curation Fee with the button below.\n" +
      '\n' +
      'The remaining balance is paid directly to the guide on or before the trip date. FjordAnglers retains the deposit as a Booking & Curation Fee.\n' +
      '---\n' +
      'This link expires after 24 hours. If you have any questions, just reply to this email.',
    steps: null,
    ctaLabel: 'Pay the deposit',
    signature: 'Tymon\nFjordAnglers',
  },
  deposit_confirmed_angler: {
    subject: 'Booking confirmed — {tripTitle}',
    preheader: 'Your deposit has been received and your booking is confirmed.',
    eyebrow: 'Deposit received',
    heading: 'Your booking is confirmed, {firstName}.',
    body:
      "Your deposit has been received and your booking for {tripTitle} is now confirmed. We're looking forward to your trip.\n" +
      '---\n' +
      "Questions? Just reply to this email and we'll help.",
    steps: {
      eyebrow: 'Before your trip',
      title: 'What happens next',
      items: [
        { title: 'Full trip details.', text: "We'll be in touch with the plan for your days." },
        { title: "Your guide's contact.", text: "You'll get the guide's contact information from us." },
        { title: 'The remaining balance.', text: "We'll send instructions for paying it. The balance is paid directly to the guide, not through FjordAnglers." },
      ],
    },
    ctaLabel: null,
    signature: 'Tymon\nFjordAnglers',
  },
  after_trip_message: {
    subject: 'After the trip',
    preheader: '',
    eyebrow: '',
    heading: 'After the trip',
    body: `Hi {firstName},

Thank you for fishing with us. I hope the days on the water with {guideName} were what you came for.

If you have two minutes, would you tell other anglers how it went? It helps them more than anything we could write ourselves:
{reviewLink}

And if something wasn't right, just reply to this message. I'd like to know.`,
    steps: null,
    ctaLabel: null,
    signature: 'Tymon\nFjordAnglers',
  },
}

// ─── What the panel says about each mail ──────────────────────────────────────

export interface EmailTemplateInfo {
  title: string
  /** When the client gets it. */
  sentWhen: string
  /**
   * Is it going out today? Two of the three are built and editable but not sent (tj, 2026-12-20):
   * no screen sends the deposit-link mail (the link goes in a letter from the reply box), and the
   * confirmation is off behind POST_DEPOSIT_PARTY_EMAILS_ENABLED (apps/web, stripe-deposit webhook;
   * a test there holds the two in step).
   */
  sentNow: boolean
  /** The variables that can have a value in this mail; the others are always empty in it. */
  variables: readonly EmailVariable[]
  /**
   * A plain reply in the client's conversation, sent by a person from the reply box (FA-A.38): only the
   * text and the signature are used, so only they are edited.
   */
  plainReply?: true
  /** A note under the subject field, where the subject is not always the one in the row. */
  subjectNote: string | null
}

export const EMAIL_TEMPLATE_INFO: Record<EmailTemplateKey, EmailTemplateInfo> = {
  inquiry_received_angler: {
    title: 'Inquiry received',
    sentWhen: 'Right after a client sends the form on the site.',
    sentNow: true,
    variables: ['firstName', 'tripTitle', 'replyBy', 'dates', 'ref', 'country'],
    subjectNote: 'This subject becomes the subject of the whole conversation with the client: every later e-mail is “Re: ” plus this line.',
  },
  deposit_link_angler: {
    title: 'Deposit link',
    sentWhen: 'With the link to pay the deposit.',
    sentNow: false,
    variables: ['firstName', 'tripTitle', 'guideName', 'dates', 'ref', 'country'],
    subjectNote: 'Used only when this e-mail starts the conversation. In a running conversation the subject is “Re: ” plus the conversation’s subject.',
  },
  deposit_confirmed_angler: {
    title: 'Deposit confirmed',
    sentWhen: 'After the client pays the deposit.',
    sentNow: false,
    variables: ['firstName', 'tripTitle', 'guideName', 'dates', 'ref', 'country'],
    subjectNote: null,
  },
  after_trip_message: {
    title: 'After the trip',
    sentWhen: 'Ready in the reply box from “Opieka”, at the after-trip contact. A person edits it and sends it.',
    sentNow: true,
    plainReply: true,
    variables: ['firstName', 'guideName', 'reviewLink'],
    subjectNote: null,
  },
}

// ─── Body: the text above the card and the text at the end ────────────────────

const BODY_SPLIT = /^[ \t]*---[ \t]*$/m

/** `body` as the two texts of a mail. Without a `---` line everything is above the card. */
export function splitBody(body: string): { intro: string; outro: string } {
  const text = body.replace(/\r\n?/g, '\n')
  const match = BODY_SPLIT.exec(text)
  if (match == null) return { intro: text.trim(), outro: '' }
  return { intro: text.slice(0, match.index).trim(), outro: text.slice(match.index + match[0].length).trim() }
}

export function joinBody(intro: string, outro: string): string {
  const top = intro.trim()
  const end = outro.trim()
  return end === '' ? top : `${top}\n---\n${end}`
}

// ─── The editor's rules ───────────────────────────────────────────────────────
// The table holds the same limits (CHECK constraints); these give the author a sentence first.

const SUBJECT_MAX = 200
const PREHEADER_MAX = 300
const EYEBROW_MAX = 80
const HEADING_MAX = 200
const BODY_PART_MAX = 2900
const STEP_TITLE_MAX = 120
const STEP_TEXT_MAX = 400
const CTA_MAX = 80
const SIGNATURE_MAX = 200
/** The design has three numbered steps. */
const STEP_COUNT = 3

/** One line of text with known variables only. */
const line = (label: string, max: number, required: boolean) =>
  z.string()
    .transform(value => value.trim())
    .pipe(
      z.string()
        .min(required ? 1 : 0, `${label} cannot be blank`)
        .max(max, `${label} is too long — ${max} characters at most`)
        .refine(value => !/[\r\n]/.test(value), `${label} must be one line`),
    )
    .superRefine(checkVariables)

/** Text that may have line breaks, with known variables only. */
const block = (label: string, max: number, required: boolean) =>
  z.string()
    .transform(value => value.replace(/\r\n?/g, '\n').trim())
    .pipe(
      z.string()
        .min(required ? 1 : 0, `${label} cannot be blank`)
        .max(max, `${label} is too long — ${max} characters at most`),
    )
    .superRefine(checkVariables)

function checkVariables(value: string, ctx: z.RefinementCtx): void {
  const problem = variableProblem(value)
  if (problem != null) ctx.addIssue({ code: 'custom', message: problem })
}

const bodyPart = (label: string, required: boolean) =>
  block(label, BODY_PART_MAX, required)
    .refine(value => !BODY_SPLIT.test(value), `${label}: a line with only “---” is not allowed`)

/** What the form of one mail sends. `steps` and `ctaLabel` are null for a mail that has no such block. */
const emailTemplateFormSchema = z.strictObject({
  subject: line('Subject', SUBJECT_MAX, true),
  preheader: line('Preview line', PREHEADER_MAX, false),
  eyebrow: line('Label above the heading', EYEBROW_MAX, false),
  heading: line('Heading', HEADING_MAX, true),
  intro: bodyPart('Text above the card', true),
  outro: bodyPart('Text at the end', false),
  steps: z.strictObject({
    eyebrow: line('Label above the steps', EYEBROW_MAX, false),
    title: line('Title of the steps', HEADING_MAX, true),
    items: z.array(z.strictObject({
      title: line('Step title', STEP_TITLE_MAX, true),
      text: line('Step text', STEP_TEXT_MAX, true),
    })).length(STEP_COUNT, `There are ${STEP_COUNT} steps`),
  }).nullable(),
  ctaLabel: line('Button', CTA_MAX, true).nullable(),
  signature: block('Signature', SIGNATURE_MAX, false),
})

export type EmailTemplateForm = z.input<typeof emailTemplateFormSchema>

/** A field of the form → what is wrong with it. */
export type EmailTemplateFormErrors = Record<string, string>

export type CheckedEmailTemplate =
  | { ok: true; texts: EmailTemplateTexts }
  | { ok: false; errors: EmailTemplateFormErrors }

/**
 * Check a form against the rules of its mail. Which blocks a mail has is fixed in code (only texts are
 * edited): a form cannot add steps or a button to a mail without one, nor take them away.
 */
export function checkEmailTemplateForm(key: EmailTemplateKey, form: unknown): CheckedEmailTemplate {
  const parsed = emailTemplateFormSchema.safeParse(form)
  if (!parsed.success) {
    const errors: EmailTemplateFormErrors = {}
    for (const issue of parsed.error.issues) {
      const field = issue.path.join('.') || 'form'
      errors[field] ??= issue.message
    }
    return { ok: false, errors }
  }

  const shape = DEFAULT_EMAIL_TEMPLATES[key]
  const errors: EmailTemplateFormErrors = {}
  if ((shape.steps == null) !== (parsed.data.steps == null)) {
    errors.steps = shape.steps == null ? 'This e-mail has no steps' : 'This e-mail has steps — they cannot be removed'
  }
  if ((shape.ctaLabel == null) !== (parsed.data.ctaLabel == null)) {
    errors.ctaLabel = shape.ctaLabel == null ? 'This e-mail has no button' : 'This e-mail has a button — its label cannot be removed'
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors }

  const { intro, outro, ...rest } = parsed.data
  return { ok: true, texts: { ...rest, body: joinBody(intro, outro) } }
}

/** A text set as the form shows it. */
export function emailTemplateFormOf(texts: EmailTemplateTexts): EmailTemplateForm {
  const { body, ...rest } = texts
  return { ...rest, ...splitBody(body) }
}

// ─── A stored row → texts ─────────────────────────────────────────────────────

const storedSteps = z.object({
  eyebrow: z.string().catch(''),
  title: z.string().catch(''),
  items: z.array(z.object({ title: z.string(), text: z.string() })).min(1),
})

/**
 * The texts of a stored row, or null when it cannot be a mail (no subject, heading or body). The
 * row may have been written past the panel, so nothing in it is trusted to have a shape: broken
 * steps are left out, and the sender uses the copy in code for a row that is not usable at all.
 */
export function emailTemplateTextsOfRow(row: {
  subject: string | null
  preheader: string | null
  eyebrow: string | null
  heading: string | null
  body: string | null
  steps: unknown
  cta_label: string | null
  signature: string | null
}): EmailTemplateTexts | null {
  const subject = row.subject?.trim() ?? ''
  const heading = row.heading?.trim() ?? ''
  const body = row.body?.trim() ?? ''
  if (subject === '' || heading === '' || body === '') return null
  const steps = storedSteps.safeParse(row.steps)
  return {
    subject,
    preheader: row.preheader ?? '',
    eyebrow: row.eyebrow ?? '',
    heading,
    body,
    steps: steps.success ? steps.data : null,
    ctaLabel: row.cta_label,
    signature: row.signature ?? '',
  }
}
