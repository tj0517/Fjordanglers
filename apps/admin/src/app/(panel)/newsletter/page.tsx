import { newsletterRecipients } from '@fa/db/newsletter'
import { getNewsletterFooter, listNewsletters } from '@fa/db/newsletters'
import { readBlogPosts } from '@fa/db/queries'
import { FooterForm } from '@/components/newsletters/footer-form'
import { NewsletterList, type NewsletterItem } from '@/components/newsletters/newsletter-list'
import { publicSiteUrl } from '@/lib/cms/public-site'
import { whenText } from '@/lib/newsletters/time'
import { staffPage } from '@/lib/panel-page'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Warsaw' })
const by = (name: string | null) => (name == null ? '' : ` by ${name}`)
const people = (count: number | null) => (count === 1 ? '1 person' : `${count ?? 0} people`)

type Row = Awaited<ReturnType<typeof listNewsletters>>[number]
function metaOf(row: Row): string {
  switch (row.status) {
    case 'draft': return `Changed ${whenText(row.updatedAt)}${by(row.changedBy)}`
    case 'scheduled': return `Goes out ${row.scheduledAt == null ? '' : whenText(row.scheduledAt)} (Polish time) · scheduled${by(row.sentByName)}`
    case 'sending': return `Started ${whenText(row.updatedAt)}${by(row.sentByName)}. This can take a few minutes.`
    case 'sent': return `Sent ${row.sentAt == null ? '' : whenText(row.sentAt)}${by(row.sentByName)} · ${people(row.recipientCount)}`
    case 'failed': return `Tried ${whenText(row.updatedAt)}${by(row.sentByName)}`
  }
}

export default staffPage(async () => {
  const [recipients, rows, posts, footer] = await Promise.all([newsletterRecipients(), listNewsletters(), readBlogPosts(), getNewsletterFooter()])
  const items: NewsletterItem[] = rows.map(row => ({
    id: row.id, title: row.subject || 'No subject yet', group: row.status, meta: metaOf(row),
    canReopen: row.status === 'failed' && row.campaignRequestedAt == null, failure: row.status === 'failed' ? row.failure : null,
  }))
  const choices = posts.map(post => ({ slug: post.slug, title: post.title, image: new URL(post.imageUrl, publicSiteUrl()).href, date: day(post.publishedAt) }))
  return (
    <NewsletterList recipients={recipients.length} items={items} posts={choices}>
      <FooterForm initial={footer} />
    </NewsletterList>
  )
})
