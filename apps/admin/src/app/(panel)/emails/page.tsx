import Link from 'next/link'
import { listEmailTemplates } from '@fa/db/email-templates'
import { EMAIL_TEMPLATE_INFO } from '@fa/db/shared/email-templates/templates'
import { CARD } from '@/components/ui/controls'
import { staffPage } from '@/lib/panel-page'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

export default staffPage(async () => {
  const templates = await listEmailTemplates()
  return (
    <div className="max-w-5xl px-4 py-6 lg:px-8 lg:py-8">
      <h1 className="text-foreground text-3xl font-bold f-display">Emails</h1>
      <p className="mt-1 text-sm f-body text-foreground/55">The texts of the e-mails clients get automatically. A saved change is in the next e-mail that goes out.</p>
      <ul className={`mt-6 divide-y divide-primary/8 ${CARD}`}>
        {templates.map(({ key, texts, updatedAt, updatedBy }) => {
          const info = EMAIL_TEMPLATE_INFO[key]
          return (
            <li key={key}>
              <Link href={`/emails/${key}`} className="block px-4 py-3.5 lg:px-5 hover:bg-primary/3">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold f-body text-foreground">{info.title}</span>
                  {!info.sentNow && <span className="rounded-full border border-primary/12 px-2 py-0.5 text-[11px] f-body text-foreground/55">Not sent at the moment</span>}
                  {texts == null && <span className="rounded-full border border-accent/35 bg-accent/5 px-2 py-0.5 text-[11px] f-body text-foreground/70">Using the built-in text</span>}
                </span>
                <span className="mt-0.5 block text-sm f-body text-foreground/55">{info.sentWhen}</span>
                <span className="mt-0.5 block text-xs f-body text-foreground/45">
                  {updatedBy != null && updatedAt != null ? `Changed ${day(updatedAt)}` : 'Not changed yet'}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
})
