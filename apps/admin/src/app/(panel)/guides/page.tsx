import { listGuides } from '@fa/db/guides/overview'
import { GuideList } from '@/components/guides/guide-list'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async () => (
  <div className="px-4 py-6 lg:px-8 lg:py-8">
    <h1 className="text-foreground text-3xl font-bold f-display">Guides</h1>
    <GuideList guides={await listGuides()} />
  </div>
))
