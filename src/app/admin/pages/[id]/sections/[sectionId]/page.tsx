import { notFound } from 'next/navigation'
import { getLandingPageForAdmin, listLandingRefOptions } from '@/lib/supabase/landing-admin'
import { toFormValue } from '@/lib/landing/editor'
import { SectionEditorPage } from '@/components/admin/landing/section-editor-page'

/** /admin/pages/<id>/sections/<sectionId> (FA-7.02): one section's background, visibility and content. */
export default async function EditLandingSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; sectionId: string }>
  searchParams: Promise<{ added?: string }>
}) {
  const { id, sectionId } = await params
  const { added } = await searchParams
  const page = await getLandingPageForAdmin(id)
  const section = page?.sections.find(s => s.id === sectionId)
  if (page == null || section == null) notFound()

  return (
    <SectionEditorPage
      refOptions={await listLandingRefOptions()}
      key={section.id}
      page={page}
      sectionId={section.id}
      type={section.type}
      note={added === '1' ? 'Section added (hidden). Tick “Section is shown on the page” when it is ready.' : undefined}
      initial={{
        background: section.background,
        visible: section.visible,
        content: {
          eyebrow: section.eyebrow,
          heading: section.heading,
          subtitle: section.subtitle,
          body: section.body,
          photos: section.photos.map(p => ({ path: p.path, alt: p.alt, focus: p.focus })),
          items: toFormValue(section.items),
          form_texts: toFormValue(section.formTexts ?? {}),
        },
      }}
    />
  )
}
