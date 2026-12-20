import Link from 'next/link'
import { notFound } from 'next/navigation'
import { env } from '@fa/db/env'
import { getSharedSectionForAdmin } from '@fa/db/landing-shared'
import { listLandingRefOptions } from '@fa/db/landing-admin'
import { photosIn, toFormValue } from '@fa/db/shared/landing/editor'
import { sectionFormSchema, sectionTypeLabel } from '@fa/db/shared/landing/section-types'
import { sharingRefusal } from '@fa/db/shared/landing/shared-section-types'
import { LandingEditorProvider } from '../editor-context'
import { SharedSectionForm } from '../shared-section-form'
import { Crumbs } from '../crumbs'
import type { CmsLinks } from '../links'

/** <pages>/shared/<id> (FA-7.12): one shared section's name and content, and the pages a save changes. */
export async function SharedSectionScreen({ links, id }: { links: CmsLinks; id: string }) {
  const shared = await getSharedSectionForAdmin(id)
  if (shared == null) notFound()

  // The strictest schema of the kinds using it: `page` whenever a page page uses it, or none does.
  const kind = shared.kinds.length === 0 || shared.kinds.includes('page') ? 'page' : shared.kinds[0]
  const schema = sectionFormSchema(shared.type, kind)
  const refusal = sharingRefusal(shared.type)
  const library = [...new Map(photosIn([shared.photos, shared.items]).map(p => [p.path, { path: p.path, alt: '' }])).values()]

  return (
    <LandingEditorProvider sharedSectionId={shared.id} supabaseUrl={env.NEXT_PUBLIC_SUPABASE_URL} library={library} refOptions={await listLandingRefOptions()}>
      <div className="px-4 sm:px-6 lg:px-10 py-6 lg:py-10 max-w-[900px]">
        <Crumbs links={links} steps={[{ label: 'Shared', href: `${links.pages}/shared` }]} here={shared.name} />

        <h1 className="text-[#0A2E4D] text-xl font-bold f-display mb-1">Edit shared section — {sectionTypeLabel(shared.type)}</h1>
        <p className="text-sm f-body mb-8" style={{ color: 'rgba(10,46,77,0.5)' }}>
          One content for every page that uses it. Position, visibility and background are set on each page.
        </p>

        {refusal != null ? (
          <p role="alert" className="text-sm f-body" style={{ color: '#B3261E' }}>This type cannot be shared. {refusal}</p>
        ) : schema == null ? (
          <p role="alert" className="text-sm f-body" style={{ color: '#B3261E' }}>The code does not know the section type “{shared.type}”, so it cannot be edited here.</p>
        ) : (
          <SharedSectionForm
            id={shared.id}
            schema={schema}
            usedOn={shared.usedOn}
            initial={{
              name: shared.name,
              content: {
                eyebrow: shared.eyebrow,
                heading: shared.heading,
                subtitle: shared.subtitle,
                body: shared.body,
                photos: toFormValue(shared.photos),
                items: toFormValue(shared.items),
                form_texts: toFormValue(shared.formTexts ?? {}),
              },
            }}
          />
        )}
      </div>
    </LandingEditorProvider>
  )
}
