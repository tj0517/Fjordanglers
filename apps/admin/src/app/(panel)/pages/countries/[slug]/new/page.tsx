import { notFound } from 'next/navigation'
import { getNewPageChoices } from '@fa/db/hub-page-admin'
import { NewPageForm } from '@/components/pages/new-page-form'
import { PageBody, PageHeader } from '@/components/ui/page'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ slug: string }> }>(async ({ params }) => {
  const choices = await getNewPageChoices((await params).slug)
  if (choices == null) notFound()
  return (
    <>
      <PageHeader crumbs={[['Pages', '/pages'], ['New page']]} label={choices.country} title="New page" />
      <PageBody>
        <NewPageForm choices={choices} />
      </PageBody>
    </>
  )
})
