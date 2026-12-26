'use server'

import { dataChanged } from '@/lib/data-changed'
import { requireStaff } from '@fa/db/auth/guards'
import { saveEmailTemplate } from '@fa/db/email-templates'
import { emailPreviewInputSchema, emailSaveInputSchema } from '@fa/db/shared/email-templates/preview'
import { checkEmailTemplateForm, type EmailTemplateFormErrors } from '@fa/db/shared/email-templates/templates'
import { EmailSiteError, askSite } from '@/lib/emails/site'

// Each action: who is calling, then the shape of the input, then one function with that person's
// id. Arguments are `unknown` because anyone can post anything to a server action.

export type EmailSaveResult = { ok: true } | { ok: false; message: string; errors: EmailTemplateFormErrors }
export type EmailPreviewResult =
  | { ok: true; subject: string; html: string }
  | { ok: false; message: string; errors: EmailTemplateFormErrors }

const NOT_SAVED = 'Not saved. Please try again.'
const FIX_FIELDS = 'Not saved: correct the marked fields.'

/** Saves the texts of one client mail. A text with an unknown variable is refused. */
export async function saveEmailTexts(input: unknown): Promise<EmailSaveResult> {
  const { userId } = await requireStaff()
  const parsed = emailSaveInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: NOT_SAVED, errors: {} }
  const checked = checkEmailTemplateForm(parsed.data.key, parsed.data.form)
  if (!checked.ok) return { ok: false, message: FIX_FIELDS, errors: checked.errors }

  try {
    const saved = await saveEmailTemplate(parsed.data.key, checked.texts, userId)
    if (!saved) return { ok: false, message: 'This e-mail has no stored texts to save into. Tell a developer.', errors: {} }
  } catch (error) {
    console.error('[admin/emails] save failed:', error instanceof Error ? error.message : error)
    return { ok: false, message: NOT_SAVED, errors: {} }
  }
  await dataChanged('/emails')
  await dataChanged(`/emails/${parsed.data.key}`)
  return { ok: true }
}

async function onSite(input: unknown, sendTestTo: string | null): Promise<EmailPreviewResult> {
  const parsed = emailPreviewInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: 'The preview could not be made.', errors: {} }
  try {
    const answer = await askSite({ ...parsed.data, sendTestTo })
    if (!answer.ok) return { ok: false, message: 'Correct the marked fields to see the e-mail.', errors: answer.errors }
    return { ok: true, subject: answer.subject, html: answer.html }
  } catch (error) {
    if (error instanceof EmailSiteError) return { ok: false, message: error.message, errors: {} }
    throw error
  }
}

/** The mail as a client would get it, with the texts in the form (saved or not). */
export async function previewEmail(input: unknown): Promise<EmailPreviewResult> {
  await requireStaff()
  return onSite(input, null)
}

/** Sends that same mail to the signed-in person: the recipient is their account, never an input. */
export async function sendTestToMe(input: unknown): Promise<EmailPreviewResult> {
  const { userId } = await requireStaff()
  return onSite(input, userId)
}
