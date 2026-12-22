import { pageStateText } from '@fa/db/shared/landing/page-tree'
import { PageScreen } from '@fa/ui/cms/screens/page-screen'
import { PageControls } from '@/components/pages/page-controls'
import { Crumbs } from '@/components/ui/page'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ id: string }> }>(async ({ params }) => {
  const route = await params
  return (
    <>
      <Crumbs trail={[['Pages', '/pages'], ['Editor']]} />
      <PageScreen links={panelLinks()} {...route} state={pageStateText} controls={page => <PageControls page={page} />} />
    </>
  )
})
