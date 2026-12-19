import Link from 'next/link'
import { notFound } from 'next/navigation'
import { env } from '@/lib/env'
import { getSharedSectionForAdmin } from '@fa/db/landing-shared'
import { listLandingRefOptions } from '@fa/db/landing-admin'
import { photosIn, toFormValue } from '@/lib/landing/editor'
import { sectionFormSchema, sectionTypeLabel } from '@fa/db/shared/landing/section-types'
import { sharingRefusal } from '@/lib/landing/shared-section-types'
import { LandingEditorProvider } from '@/components/admin/landing/editor-context'
import { SharedSectionForm } from '@/components/admin/landing/shared-section-form'
import { requireAdminPage } from '@/lib/auth/admin-page'

/** /admin/pages/shared/<id> (FA-7.12): one shared section's name and content, and the pages a save changes. */
export default async function EditSharedSectionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage()

  const { id } = await params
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
        <div className="flex items-center gap-2 mb-8 flex-wrap">
          <Link href="/admin" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Admin</Link>
          <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
          <Link href="/admin/pages" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Pages</Link>
          <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
          <Link href="/admin/pages/shared" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Shared</Link>
          <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
          <span className="text-xs f-body font-semibold" style={{ color: '#0A2E4D' }}>{shared.name}</span>
        </div>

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
