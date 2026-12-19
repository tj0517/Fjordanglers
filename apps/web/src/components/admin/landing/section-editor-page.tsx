/**
 * The frame of /admin/pages/<id>/sections/<sectionId|new> (FA-7.02) — a Server Component: breadcrumb,
 * the type's form schema, and the photo library of the page around the generated section form.
 */
import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { env } from '@/lib/env'
import { landingPagePath, type LandingBackground, type LandingPage } from '@fa/db/shared/landing/page'
import { pagePhotoLibrary, type FormValue } from '@/lib/landing/editor'
import { sectionFormSchema, sectionTypeLabel } from '@fa/db/shared/landing/section-types'
import { LandingEditorProvider, type RefOptions } from './editor-context'
import { LandingSectionForm } from './section-form'
import { SharedPlacementForm } from './shared-placement-form'

export function SectionEditorPage({
  page,
  sectionId,
  type,
  initial,
  note,
  refOptions,
  shared,
}: {
  page: LandingPage
  sectionId: string | null
  type: string
  initial: { background: LandingBackground; visible: boolean; content: { [key: string]: FormValue } }
  note?: string
  /** The guides / offers a pointer field may pick (FA-7.04 D8). */
  refOptions?: RefOptions
  /** FA-7.12: the section draws this shared section — only its background and visibility are edited here. */
  shared?: { id: string; name: string; heading: string | null; usedOnCount: number }
}) {
  const schema = sectionFormSchema(type, page.kind)
  // FA-7.11: the address by kind; null only for a page whose address cannot be built (no preview link then).
  const path = landingPagePath(page)
  const label = path ?? page.h1

  return (
    <LandingEditorProvider pageId={page.id} supabaseUrl={env.NEXT_PUBLIC_SUPABASE_URL} library={pagePhotoLibrary(page)} refOptions={refOptions}>
      <div className="px-4 sm:px-6 lg:px-10 py-6 lg:py-10 max-w-[900px]">
        <div className="flex items-center gap-2 mb-8 flex-wrap">
          <Link href="/admin" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Admin</Link>
          <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
          <Link href="/admin/pages" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Pages</Link>
          <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
          <Link href={`/admin/pages/${page.id}`} className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>{label}</Link>
          <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
          <span className="text-xs f-body font-semibold" style={{ color: '#0A2E4D' }}>{sectionId == null ? 'New section' : 'Section'}</span>
        </div>

        <div className="flex items-start justify-between gap-4 flex-wrap mb-8">
          <div>
            <h1 className="text-[#0A2E4D] text-xl font-bold f-display mb-1">
              {sectionId == null ? 'Add a section' : 'Edit section'} — {sectionTypeLabel(type)}
            </h1>
            <p className="text-sm f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>
              {sectionId == null ? 'It goes at the end of the page and starts hidden — check it in the preview, then show it.' : label}
            </p>
            {note != null && <p role="status" className="mt-2 text-sm f-body" style={{ color: '#1F6B3A' }}>{note}</p>}
          </div>
          {path != null && (
            <Link href={`${path}/preview`} target="_blank" className="inline-flex items-center gap-1 text-sm f-body underline" style={{ color: '#0A2E4D' }}>
              Preview <ExternalLink size={12} />
            </Link>
          )}
        </div>

        {type === 'where_when' && shared == null && (
          <div data-testid="where-when-hub-calendar" className="mb-8 rounded-2xl px-4 py-3 text-sm f-body" style={{ background: 'rgba(10,46,77,0.05)', color: '#0A2E4D' }}>
            <p>
              <strong>The month calendar is shared by the whole hub /{page.hubSlug}.</strong> Its months, notes and species
              tiles are edited once, in the hub, and every page of the hub shows the same calendar. Here: the heading, the
              info cards and the month the picker opens on.
            </p>
            <Link href={`/admin/hubs/${page.hubSlug}#season-calendar`} className="mt-1 inline-block underline font-semibold">
              Edit the season calendar of /{page.hubSlug} →
            </Link>
          </div>
        )}

        {shared != null && sectionId != null ? (
          <SharedPlacementForm pageId={page.id} sectionId={sectionId} shared={shared} initial={{ background: initial.background, visible: initial.visible }} />
        ) : schema == null ? (
          <p role="alert" className="text-sm f-body" style={{ color: '#B3261E' }}>
            The code does not know the section type “{type}”, so it cannot be edited here and the page does not show it.
            Delete it from the page’s list, or ask a developer.
          </p>
        ) : (
          <LandingSectionForm pageId={page.id} sectionId={sectionId} type={type} schema={schema} initial={initial} />
        )}
      </div>
    </LandingEditorProvider>
  )
}
