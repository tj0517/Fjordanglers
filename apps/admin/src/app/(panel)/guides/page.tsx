import { listGuides } from '@fa/db/guides/overview'
import { GuideList } from '@/components/guides/guide-list'
import { staffPage } from '@/lib/panel-page'

interface Props { searchParams?: Promise<Record<string, string | string[] | undefined>> }

export default staffPage(async ({ searchParams }: Props) => {
  const [guides, params = {}] = await Promise.all([listGuides(), searchParams])
  const text = (name: string) => { const value = params[name]; return typeof value === 'string' ? value : '' }

  return (
    <div className="px-4 py-6 lg:px-8 lg:py-8">
      <h1 className="text-foreground text-3xl font-bold f-display">Guides</h1>
      <GuideList guides={guides} initial={{ q: text('q'), country: text('country'), status: text('status') }} />
    </div>
  )
})
