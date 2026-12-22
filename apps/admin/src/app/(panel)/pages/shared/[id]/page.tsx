import { SharedSectionScreen } from '@fa/ui/cms/screens/shared-section-screen'
import { Crumbs } from '@/components/ui/page'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ id: string }> }>(async ({ params }) => {
  const route = await params
  return (
    <>
      <Crumbs trail={[['Pages', '/pages'], ['Shared', '/pages/shared'], ['Section']]} />
      <SharedSectionScreen links={panelLinks()} {...route} />
    </>
  )
})
