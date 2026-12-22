import { HubSettingsScreen } from '@fa/ui/cms/screens/hub-settings-screen'
import { Crumbs } from '@/components/ui/page'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ slug: string }> }>(async ({ params }) => {
  const route = await params
  return (
    <>
      <Crumbs trail={[['Pages', '/pages'], ['Country settings']]} />
      <HubSettingsScreen links={panelLinks()} {...route} />
    </>
  )
})
