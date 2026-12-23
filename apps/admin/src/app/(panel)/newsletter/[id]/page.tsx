import { notFound } from 'next/navigation'
import { z } from 'zod'
import { env } from '@fa/db/env'
import { newsletterRecipients } from '@fa/db/newsletter'
import { getNewsletter } from '@fa/db/newsletters'
import { MailFrame } from '@/components/newsletters/mail-frame'
import { NewsletterEditor } from '@/components/newsletters/newsletter-editor'
import { PageBody, PageHeader } from '@/components/ui/page'
import { EmptyState, ErrorBox } from '@/components/ui/states'
import { whenText } from '@/lib/newsletters/time'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async ({ params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()
  const [row, recipients] = await Promise.all([getNewsletter(id), newsletterRecipients()])
  if (row == null) notFound()
  const title = row.subject || 'New newsletter'
  const head = { crumbs: [['Newsletter', '/newsletter'], [title]] as [string, string?][], label: 'Newsletter', title }

  if (row.status === 'draft') {
    if (row.content == null) {
      return <><PageHeader {...head} /><PageBody><EmptyState title="This draft cannot be opened." text="Make a new one, or tell a developer." /></PageBody></>
    }
    return (
      <NewsletterEditor
        // Another version from the server is another form: the one on the screen never mixes the two.
        key={row.id}
        id={row.id} initialVersion={row.updatedAt} initialTestedHash={row.testedHash} recipients={recipients.length} storage={env.NEXT_PUBLIC_SUPABASE_URL}
        initial={{ subject: row.subject, inboxText: row.inboxText, signature: row.signature, content: row.content }}
      />
    )
  }

  const sub = {
    scheduled: `Goes out ${row.scheduledAt == null ? '' : whenText(row.scheduledAt)} (Polish time). Cancel it in the list to change it.`,
    sending: 'Being sent now.',
    sent: `Sent ${row.sentAt == null ? '' : whenText(row.sentAt)} to ${row.recipientCount === 1 ? '1 person' : `${row.recipientCount ?? 0} people`}. This is the mail that went out.`,
    failed: 'Not sent.',
  }[row.status]
  return (
    <>
      <PageHeader {...head} sub={sub} />
      <PageBody className="max-w-4xl">
        {row.failure != null && <ErrorBox>{row.failure}</ErrorBox>}
        <section aria-label="Preview"><MailFrame subject={row.subject} inboxText={row.inboxText} html={row.html} /></section>
      </PageBody>
    </>
  )
})
