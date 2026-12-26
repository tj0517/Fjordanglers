import { Link } from '@/components/ui/link'
import { Plus } from 'lucide-react'
import { listGuides } from '@fa/db/guides/overview'
import { ExtractAllButton } from '@/components/guides/extract-button'
import { GuideList } from '@/components/guides/guide-list'
import { GuidesTabs } from '@/components/guides/guides-tabs'
import { buttonClass } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { staffPage } from '@/lib/panel-page'

/** The run for all guides calls one guide per request; each may read for up to a minute or two (FA-A.15). */
export const maxDuration = 300

export default staffPage(async () => {
  const guides = await listGuides()
  return (
    <>
      <PageHeader
        crumbs={[['Guides']]} label="FjordAnglers Admin" title="Guides"
        actions={<>
          <ExtractAllButton guideIds={guides.map(g => g.id)} />
          <Link href="/guides/new" className={buttonClass('accent')}><Plus size={15} aria-hidden />New guide</Link>
        </>}
        tabs={<GuidesTabs active="guides" />}
      />
      <PageBody>
        <GuideList guides={guides} />
      </PageBody>
    </>
  )
})
