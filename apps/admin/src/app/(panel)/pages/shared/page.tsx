import { SharedScreen } from '@fa/ui/cms/screens/shared-screen'
import { PagesHeader } from '@/components/pages/pages-header'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage(() => (
  <>
    <PagesHeader active="shared" crumbs={[['Pages', '/pages'], ['Shared']]} />
    <SharedScreen links={panelLinks()} />
  </>
))
