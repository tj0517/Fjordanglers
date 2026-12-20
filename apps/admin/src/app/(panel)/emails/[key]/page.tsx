import Link from 'next/link'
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
    <div className="px-4 py-6 lg:px-8 lg:py-8">
      <Link href="/emails" className="text-sm f-body text-foreground/45 hover:text-foreground">← Emails</Link>
      <h1 className="mt-1 text-foreground text-3xl font-bold f-display">{info.title}</h1>
      <p className="mt-1 text-sm f-body text-foreground/55">
        {info.sentWhen}{!info.sentNow && ' Not sent at the moment — the texts are kept for when it is switched on.'}
      </p>
      <EmailEditor
        templateKey={key}
        initial={emailTemplateFormOf(stored ?? DEFAULT_EMAIL_TEMPLATES[key])}
        variables={info.variables}
        subjectNote={info.subjectNote}
      />
    </div>
  )
})
