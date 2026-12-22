import { WatersScreen } from '@fa/ui/cms/screens/waters-screen'
import { Crumbs } from '@/components/ui/page'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ id: string }> }>(async ({ params }) => {
  const route = await params
  return (
    <>
      <Crumbs trail={[['Pages', '/pages'], ['Editor', `/pages/${route.id}`], ['Waters']]} />
      <WatersScreen links={panelLinks()} {...route} />
    </>
  )
})
