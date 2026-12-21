/**
 * The texts of the client e-mails (`email_templates`, FA-7.19): read by the site when a mail goes
 * out, read and saved by the panel's Emails section.
 *
 * SERVER-ONLY: the service-role client. Every caller that writes has checked who is calling
 * (`requireStaff()`) and passes that person's id; the database stamps the row and writes the audit
 * line itself.
 */
import { createServiceClient } from './server'
import {
  EMAIL_TEMPLATE_KEYS, emailTemplateTextsOfRow, isEmailTemplateKey, type EmailTemplateKey, type EmailTemplateTexts,
} from './shared/email-templates/templates'

const COLUMNS = 'key, subject, preheader, eyebrow, heading, body, steps, cta_label, signature, updated_at, updated_by'

/**
 * The stored texts of one mail. Null when there is no usable row. Throws when the read fails — the
 * sender catches both and uses the copy in code: a mail always goes out.
 */
export async function getEmailTemplateTexts(key: EmailTemplateKey): Promise<EmailTemplateTexts | null> {
  const { data, error } = await createServiceClient().from('email_templates').select(COLUMNS).eq('key', key).maybeSingle()
  if (error != null) throw new Error(`email_templates read failed: ${error.message}`)
  return data == null ? null : emailTemplateTextsOfRow(data)
}

export interface StoredEmailTemplate {
  key:       EmailTemplateKey
  /** Null: no row, or a row that cannot be a mail — the copy in code is what goes out. */
  texts:     EmailTemplateTexts | null
  updatedAt: string | null
  /** Who saved it last. Null: never changed in the panel. */
  updatedBy: string | null
}

/** Every editable mail, in menu order, with what is stored for it. */
export async function listEmailTemplates(): Promise<StoredEmailTemplate[]> {
  const { data, error } = await createServiceClient().from('email_templates').select(COLUMNS)
  if (error != null) throw new Error(`email_templates read failed: ${error.message}`)
  return EMAIL_TEMPLATE_KEYS.map(key => {
    const row = (data ?? []).find(r => r.key === key)
    return { key, texts: row != null ? emailTemplateTextsOfRow(row) : null, updatedAt: row?.updated_at ?? null, updatedBy: row?.updated_by ?? null }
  })
}

/**
 * Saves the texts of one mail. `texts` must come from `checkEmailTemplateForm` — unknown variables
 * were refused there. Returns false when the mail has no row to save into.
 */
export async function saveEmailTemplate(key: EmailTemplateKey, texts: EmailTemplateTexts, actorId: string): Promise<boolean> {
  if (!isEmailTemplateKey(key)) return false
  const { data, error } = await createServiceClient()
    .from('email_templates')
    .update({
      subject:    texts.subject,
      preheader:  texts.preheader,
      eyebrow:    texts.eyebrow,
      heading:    texts.heading,
      body:       texts.body,
      steps:      texts.steps == null ? null : { eyebrow: texts.steps.eyebrow, title: texts.steps.title, items: texts.steps.items.map(({ title, text }) => ({ title, text })) },
      cta_label:  texts.ctaLabel,
      signature:  texts.signature,
      updated_by: actorId,
    })
    .eq('key', key)
    .select('key')
  if (error != null) throw new Error(`email_templates save failed: ${error.message}`)
  return (data ?? []).length > 0
}

/**
 * The address of a person who may use the panel, for "Send test to me". Null for anyone else: the
 * site checks the role itself and does not take the panel's word for it.
 */
export async function panelUserEmail(userId: string): Promise<string | null> {
  const db = createServiceClient()
  const { data: profile, error } = await db.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (error != null) throw new Error(`profiles read failed: ${error.message}`)
  if (profile?.role !== 'admin' && profile?.role !== 'staff') return null
  const { data: user, error: userError } = await db.auth.admin.getUserById(userId)
  if (userError != null) throw new Error(`user read failed: ${userError.message}`)
  return user.user?.email ?? null
}
