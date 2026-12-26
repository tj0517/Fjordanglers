import { Link } from '@/components/ui/link'
import { listEmailTemplates } from '@fa/db/email-templates'
import { EMAIL_TEMPLATE_INFO } from '@fa/db/shared/email-templates/templates'
import { StateBadge } from '@/components/pages/state-badge'
import { CARD } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { staffPage } from '@/lib/panel-page'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

const COLUMNS = 'lg:grid-cols-[24fr_40fr_20fr_16fr]'

export default staffPage(async () => {
  const templates = await listEmailTemplates()
  return (
    <>
      <PageHeader
        crumbs={[['Emails']]} label="FjordAnglers Admin" title="Emails"
        sub="The texts of the e-mails clients get automatically, and of the message after a trip. A saved change is in the next one that goes out."
      />
      <PageBody>
        <div className={`overflow-hidden text-[13.5px] ${CARD}`}>
          <div aria-hidden className={`hidden h-[34px] items-center border-b border-line bg-background text-xs font-medium text-muted lg:grid ${COLUMNS}`}>
            <span className="px-4">E-mail</span><span className="px-4">When</span><span className="px-4">State</span><span className="px-4 text-right">Changed</span>
          </div>
          <ul className="divide-y divide-line-soft">
            {templates.map(({ key, texts, updatedAt, updatedBy }) => {
              const info = EMAIL_TEMPLATE_INFO[key]
              return (
                <li key={key}>
                  <Link href={`/emails/${key}`} className={`grid gap-1 px-4 py-3 text-primary transition-colors hover:bg-wash lg:items-start lg:gap-0 lg:px-0 lg:py-2.5 ${COLUMNS}`}>
                    <span className="font-semibold lg:px-4">{info.title}</span>
                    <span className="text-muted lg:px-4">{info.sentWhen}</span>
                    <span className="flex flex-wrap items-center gap-2 lg:contents">
                      <span className="flex flex-wrap items-center gap-2 empty:hidden lg:px-4 lg:empty:block">
                        {!info.sentNow && <StateBadge off>Not sent at the moment</StateBadge>}
                        {texts == null && <StateBadge>Using the built-in text</StateBadge>}
                      </span>
                      <span className="text-[12.5px] text-muted lg:px-4 lg:text-right lg:text-[13.5px]">
                        {updatedBy != null && updatedAt != null ? `Changed ${day(updatedAt)}` : 'Not changed yet'}
                      </span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      </PageBody>
    </>
  )
})
