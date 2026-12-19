import { pageStateText } from '@fa/db/shared/landing/page-tree'
import { PageScreen } from '@fa/ui/cms/screens/page-screen'
import { PageControls } from '@/components/pages/page-controls'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ id: string }> }>(async ({ params }) => (
  <PageScreen links={panelLinks()} {...await params} state={pageStateText} controls={page => <PageControls page={page} />} />
))
