import { notFound } from 'next/navigation'
import { getLandingPageForAdmin, listLandingRefOptions } from '@fa/db/landing-admin'
import { getSharedSectionForAdmin } from '@fa/db/landing-shared'
import { toFormValue } from '@fa/db/shared/landing/editor'
import { OWN_LIST_SECTION_TYPES } from '@fa/db/shared/landing/shared-section-types'
import { SectionEditorPage } from '../section-editor-page'
import type { CmsLinks } from '../links'

/** <pages>/<id>/sections/<sectionId> (FA-7.02): one section's background, visibility and content. */
export async function SectionScreen({ links, id, sectionId, added }: { links: CmsLinks; id: string; sectionId: string; added?: string }) {
  const page = await getLandingPageForAdmin(id)
  const section = page?.sections.find(s => s.id === sectionId)
  if (page == null || section == null) notFound()
  // FA-7.12: a section drawing a shared section edits only its background and visibility here, and (FA-7.25)
  // its own guides / questions — the rows the page draws before the shared section's.
  const shared = section.sharedSectionId != null ? await getSharedSectionForAdmin(section.sharedSectionId) : null

  const drawn = Array.isArray(section.items) ? section.items : []
  const sharedCount = Array.isArray(shared?.items) ? shared.items.length : 0
  const ownItems = OWN_LIST_SECTION_TYPES.has(section.type) ? toFormValue(drawn.slice(0, drawn.length - sharedCount)) : null

  return (
    <SectionEditorPage
      links={links}
      refOptions={await listLandingRefOptions()}
      key={section.id}
      page={page}
      sectionId={section.id}
      type={section.type}
      note={added === '1' ? 'Section added (hidden). Tick “Section is shown on the page” when it is ready.' : undefined}
      shared={shared == null ? undefined : { id: shared.id, name: shared.name, heading: shared.heading, usedOnCount: shared.usedOn.length, ownItems }}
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
