import { listLandingPagesForAdmin } from '@fa/db/landing-admin'
import { PageTree } from '@/components/pages/page-tree'
import { PagesHeader } from '@/components/pages/pages-header'
import { PageBody } from '@/components/ui/page'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async () => (
  <>
    <PagesHeader active="pages" crumbs={[['Pages']]} />
    <PageBody>
      <PageTree pages={await listLandingPagesForAdmin()} />
    </PageBody>
  </>
))
