import Link from 'next/link'
import { listGuides } from '@fa/db/guides/overview'
import { ExtractAllButton } from '@/components/guides/extract-button'
import { GuideList } from '@/components/guides/guide-list'
import { buttonClass } from '@/components/guides/ui'
import { staffPage } from '@/lib/panel-page'

/** The run for all guides calls one guide per request; each may read for up to a minute or two (FA-A.15). */
export const maxDuration = 300

export default staffPage(async () => {
  const guides = await listGuides()
  return (
    <div className="px-4 py-6 lg:px-8 lg:py-8">
      <h1 className="text-foreground text-3xl font-bold f-display">Guides</h1>
      <p className="mt-3"><Link href="/guides/new" className={`inline-block ${buttonClass('primary')}`}>New guide</Link></p>
      <ExtractAllButton guideIds={guides.map(g => g.id)} />
      <GuideList guides={guides} />
    </div>
  )
})
