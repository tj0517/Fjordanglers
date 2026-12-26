import { notFound } from 'next/navigation'
import { getEmailTemplateTexts } from '@fa/db/email-templates'
import { DEFAULT_EMAIL_TEMPLATES, EMAIL_TEMPLATE_INFO, emailTemplateFormOf, isEmailTemplateKey } from '@fa/db/shared/email-templates/templates'
import { EmailEditor } from '@/components/emails/email-editor'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async ({ params }: { params: Promise<{ key: string }> }) => {
  const { key } = await params
  if (!isEmailTemplateKey(key)) notFound()
  const info = EMAIL_TEMPLATE_INFO[key]
  // No usable row: the form starts from the text in code, which is what goes out then.
  const stored = await getEmailTemplateTexts(key)

  return (
    <EmailEditor
      templateKey={key}
      title={info.title}
      sub={`${info.sentWhen}${info.sentNow ? '' : ' Not sent at the moment — the texts are kept for when it is switched on.'}`}
      initial={emailTemplateFormOf(stored ?? DEFAULT_EMAIL_TEMPLATES[key])}
      variables={info.variables}
      subjectNote={info.subjectNote}
      plainReply={info.plainReply}
    />
  )
})
