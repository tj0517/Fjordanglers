import { NewSectionScreen } from '@fa/ui/cms/screens/new-section-screen'
import { Crumbs } from '@/components/ui/page'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ id: string }>; searchParams: Promise<{ type?: string }> }>(async ({ params, searchParams }) => {
  const route = await params
  return (
    <>
      <Crumbs trail={[['Pages', '/pages'], ['Editor', `/pages/${route.id}`], ['New section']]} />
      <NewSectionScreen links={panelLinks()} {...route} type={(await searchParams).type} />
    </>
  )
})
