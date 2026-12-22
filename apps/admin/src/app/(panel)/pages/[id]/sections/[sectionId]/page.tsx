import { SectionScreen } from '@fa/ui/cms/screens/section-screen'
import { Crumbs } from '@/components/ui/page'
import { panelLinks } from '@/lib/cms/panel-links'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ id: string; sectionId: string }>; searchParams: Promise<{ added?: string }> }>(async ({ params, searchParams }) => {
  const route = await params
  return (
    <>
      <Crumbs trail={[['Pages', '/pages'], ['Editor', `/pages/${route.id}`], ['Section']]} />
      <SectionScreen links={panelLinks()} {...route} added={(await searchParams).added} />
    </>
  )
})
