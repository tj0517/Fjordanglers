import Link from 'next/link'
import { listLandingPagesForAdmin } from '@fa/db/landing-admin'
import { PageTree } from '@/components/pages/page-tree'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async () => (
  <div className="px-4 py-6 lg:px-8 lg:py-8">
    <h1 className="text-foreground text-3xl font-bold f-display">Pages</h1>
    <Link href="/pages/shared" className="mt-2 inline-block text-sm f-body text-foreground/55 underline hover:text-foreground">
      Shared sections and season calendars
    </Link>
    <PageTree pages={await listLandingPagesForAdmin()} />
  </div>
))
