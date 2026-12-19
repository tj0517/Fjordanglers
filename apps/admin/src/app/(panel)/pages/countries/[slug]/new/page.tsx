import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getNewPageChoices } from '@fa/db/hub-page-admin'
import { NewPageForm } from '@/components/pages/new-page-form'
import { staffPage } from '@/lib/panel-page'

export default staffPage<{ params: Promise<{ slug: string }> }>(async ({ params }) => {
  const choices = await getNewPageChoices((await params).slug)
  if (choices == null) notFound()
  return (
    <div className="px-4 py-6 lg:px-8 lg:py-8">
      <Link href="/pages" className="text-sm f-body text-foreground/55 underline hover:text-foreground">Pages</Link>
      <h1 className="mt-2 text-foreground text-3xl font-bold f-display">New page in {choices.country}</h1>
      <NewPageForm choices={choices} />
    </div>
  )
})
