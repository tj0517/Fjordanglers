import { notFound } from 'next/navigation'
import { getLandingPageForAdmin, listLandingRefOptions } from '@fa/db/landing-admin'
import { sectionSchema } from '@fa/db/shared/landing/section-types'
import { SectionEditorPage } from '@/components/admin/landing/section-editor-page'
import { requireAdminPage } from '@/lib/auth/admin-page'

/** /admin/pages/<id>/sections/new?type=<type> (FA-7.02): a new section of a type from the registry. */
export default async function NewLandingSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ type?: string }>
}) {
  await requireAdminPage()

  const { id } = await params
  const { type } = await searchParams
  const page = await getLandingPageForAdmin(id)
  if (page == null || type == null || sectionSchema(type) == null) notFound()

  return (
    <SectionEditorPage
      refOptions={await listLandingRefOptions()}
      page={page}
      sectionId={null}
      type={type}
      initial={{
        background: 'cream',
        visible: false,
        content: { eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [] },
      }}
    />
  )
}
