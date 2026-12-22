import { WaterScreen } from '@fa/ui/cms/screens/water-screen'
import { Crumbs } from '@/components/ui/page'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ id: string; waterId: string }> }>(async ({ params }) => {
  const route = await params
  return (
    <>
      <Crumbs trail={[['Pages', '/pages'], ['Editor', `/pages/${route.id}`], ['Waters', `/pages/${route.id}/waters`], ['Water']]} />
      <WaterScreen links={panelLinks()} {...route} />
    </>
  )
})
