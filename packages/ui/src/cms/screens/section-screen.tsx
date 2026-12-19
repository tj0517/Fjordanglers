import { notFound } from 'next/navigation'
import { getLandingPageForAdmin, listLandingRefOptions } from '@fa/db/landing-admin'
import { getSharedSectionForAdmin } from '@fa/db/landing-shared'
import { toFormValue } from '@fa/db/shared/landing/editor'
import { SectionEditorPage } from '../section-editor-page'
import type { CmsLinks } from '../links'

/** <pages>/<id>/sections/<sectionId> (FA-7.02): one section's background, visibility and content. */
export async function SectionScreen({ links, id, sectionId, added }: { links: CmsLinks; id: string; sectionId: string; added?: string }) {
  const page = await getLandingPageForAdmin(id)
  const section = page?.sections.find(s => s.id === sectionId)
  if (page == null || section == null) notFound()
  // FA-7.12: a section drawing a shared section edits only its background and visibility here.
  const shared = section.sharedSectionId != null ? await getSharedSectionForAdmin(section.sharedSectionId) : null

  return (
    <SectionEditorPage
      links={links}
      refOptions={await listLandingRefOptions()}
      key={section.id}
      page={page}
      sectionId={section.id}
      type={section.type}
      note={added === '1' ? 'Section added (hidden). Tick “Section is shown on the page” when it is ready.' : undefined}
      shared={shared == null ? undefined : { id: shared.id, name: shared.name, heading: shared.heading, usedOnCount: shared.usedOn.length }}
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
