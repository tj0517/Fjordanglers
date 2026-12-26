import { Link } from '@/components/ui/link'
import { Plus } from 'lucide-react'
import { listBlogPostsForAdmin } from '@fa/db/blog-admin'
import { StateBadge } from '@/components/pages/state-badge'
import { buttonClass } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { RowLink } from '@/components/ui/row-link'
import { EmptyState } from '@/components/ui/states'
import { ROW_HEAD, Table, TD, TH } from '@/components/ui/table'
import { staffPage } from '@/lib/panel-page'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Warsaw' })

/** Every article, drafts first (FA-A.39). */
export default staffPage(async () => {
  const posts = await listBlogPostsForAdmin()
  return (
    <>
      <PageHeader
        crumbs={[['Blog']]} label="FjordAnglers Admin" title="Blog"
        actions={<Link href="/blog/new" className={buttonClass('accent')}><Plus size={15} aria-hidden />New post</Link>}
      />
      <PageBody>
        {posts.length === 0 ? <EmptyState title="No posts yet." /> : (
          <Table aria-label="Posts">
            <thead><tr>{['Title', 'State', 'Category', 'Date'].map(name => <th key={name} scope="col" className={TH}>{name}</th>)}</tr></thead>
            <tbody>
              {posts.map(({ id, title, status, category, published_at, updated_at }) => {
                const published = status === 'published'
                return (
                  <RowLink key={id} className="hover:bg-wash">
                    <th scope="row" className={`${ROW_HEAD} min-w-56`}><Link href={`/blog/${id}`}>{title}</Link></th>
                    <td className={TD}><StateBadge off={!published}>{published ? 'Published' : 'Draft'}</StateBadge></td>
                    <td className={TD}>{category}</td>
                    <td className={`${TD} whitespace-nowrap`}>{published && published_at != null ? day(published_at) : `Changed ${day(updated_at)}`}</td>
                  </RowLink>
                )
              })}
            </tbody>
          </Table>
        )}
      </PageBody>
    </>
  )
})
