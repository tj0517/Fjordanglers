/**
 * What the panel asks the site when it wants to see a client mail (FA-7.19): the site owns the
 * templates, so it renders — with the very function a real send uses — and, for "Send test to me",
 * sends. Pure: shared by the panel (which builds the request) and the site (which checks it).
 */
import { z } from 'zod'
import { EMAIL_TEMPLATE_KEYS, type EmailTemplateFormErrors } from './templates'

/** The example client a preview is shown with. */
export const EMAIL_SAMPLE_CASES = ['iceland', 'new-zealand', 'no-country'] as const
export type EmailSampleCase = (typeof EMAIL_SAMPLE_CASES)[number]

export const EMAIL_SAMPLE_LABELS: Record<EmailSampleCase, string> = {
  'iceland':     'Iceland',
  'new-zealand': 'New Zealand',
  'no-country':  'No country',
}

export const EMAIL_PREVIEW_PATH = '/api/email-preview'

/**
 * `form` is checked by the site with the same check a save uses. `sendTestTo` is the id of the
 * signed-in panel person, never an address: the site looks the address up itself and refuses
 * anyone who has no panel role.
 */
export const emailPreviewRequestSchema = z.strictObject({
  key:        z.enum(EMAIL_TEMPLATE_KEYS),
  sample:     z.enum(EMAIL_SAMPLE_CASES),
  form:       z.unknown(),
  sendTestTo: z.uuid().nullable(),
})
export type EmailPreviewRequest = z.infer<typeof emailPreviewRequestSchema>

/** What the panel's own actions take from the form: the same, without a recipient of any kind. */
export const emailPreviewInputSchema = emailPreviewRequestSchema.omit({ sendTestTo: true })
export const emailSaveInputSchema = z.strictObject({ key: z.enum(EMAIL_TEMPLATE_KEYS), form: z.unknown() })

const HTML_MAX = 400_000

export const emailPreviewResponseSchema = z.union([
  z.strictObject({ ok: z.literal(true), subject: z.string().max(1000), html: z.string().max(HTML_MAX), text: z.string().max(HTML_MAX), sent: z.boolean() }),
  z.strictObject({ ok: z.literal(false), errors: z.record(z.string().max(100), z.string().max(500)) }),
])
export type EmailPreviewResponse =
  | { ok: true; subject: string; html: string; text: string; sent: boolean }
  | { ok: false; errors: EmailTemplateFormErrors }
