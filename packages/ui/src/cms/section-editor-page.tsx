/**
 * The frame of <pages>/<id>/sections/<sectionId|new> (FA-7.02) — a Server Component: breadcrumb,
 * the type's form schema, and the photo library of the page around the generated section form.
 */
import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { env } from '@fa/db/env'
import { landingPagePath, type LandingBackground, type LandingPage } from '@fa/db/shared/landing/page'
import { pagePhotoLibrary, type FormValue } from '@fa/db/shared/landing/editor'
import { sectionFormSchema, sectionTypeLabel } from '@fa/db/shared/landing/section-types'
import { Crumbs } from './crumbs'
import { hubCalendarHref, previewHref, type CmsLinks } from './links'
import { LandingEditorProvider, type RefOptions } from './editor-context'
import { LandingSectionForm } from './section-form'
import { SharedPlacementForm } from './shared-placement-form'

/** A section's form schema with only its list — what a page edits of a shared section with own lists (FA-7.25). */
function itemsOnly(schema: Record<string, unknown> | null): Record<string, unknown> {
  const items = (schema?.properties as Record<string, unknown> | undefined)?.items
  return { ...schema, properties: { items }, required: [] }
}

export function SectionEditorPage({
  links,
  page,
  sectionId,
  type,
  initial,
  note,
  refOptions,
  shared,
}: {
  links: CmsLinks
  page: LandingPage
  sectionId: string | null
  type: string
  initial: { background: LandingBackground; visible: boolean; content: { [key: string]: FormValue } }
  note?: string
  /** The guides / offers a pointer field may pick (FA-7.04 D8). */
  refOptions?: RefOptions
  /** FA-7.12: the section draws this shared section — here only its background and visibility, and `ownItems`, the page's own list (null = the type has none). */
  shared?: { id: string; name: string; heading: string | null; usedOnCount: number; ownItems: FormValue | null }
}) {
  const schema = sectionFormSchema(type, page.kind)
  // FA-7.11: the address by kind; null only for a page whose address cannot be built (no preview link then).
  const path = landingPagePath(page)
  const label = path ?? page.h1
  const preview = previewHref(links, { id: page.id, path })

  return (
    <LandingEditorProvider pageId={page.id} supabaseUrl={env.NEXT_PUBLIC_SUPABASE_URL} library={pagePhotoLibrary(page)} refOptions={refOptions}>
      <div className="px-4 sm:px-6 lg:px-10 py-6 lg:py-10 max-w-[900px]">
        <Crumbs links={links} steps={[{ label, href: `${links.pages}/${page.id}` }]} here={sectionId == null ? 'New section' : 'Section'} />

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
          {preview != null && (
            <a href={preview} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm f-body underline" style={{ color: '#0A2E4D' }}>
              Preview <ExternalLink size={12} />
            </a>
          )}
        </div>

        {type === 'where_when' && shared == null && (
          <div data-testid="where-when-hub-calendar" className="mb-8 rounded-2xl px-4 py-3 text-sm f-body" style={{ background: 'rgba(10,46,77,0.05)', color: '#0A2E4D' }}>
            <p>
              <strong>The month calendar is shared by the whole hub /{page.hubSlug}.</strong> Its months, notes and species
              tiles are edited once, in the hub, and every page of the hub shows the same calendar. Here: the heading, the
              info cards and the month the picker opens on.
            </p>
            <Link href={hubCalendarHref(links, page.hubSlug)} className="mt-1 inline-block underline font-semibold">
              Edit the season calendar of /{page.hubSlug} →
            </Link>
          </div>
        )}

        {shared != null && sectionId != null ? (
          <SharedPlacementForm pageId={page.id} sectionId={sectionId} shared={shared} initial={{ background: initial.background, visible: initial.visible }} own={shared.ownItems == null ? null : { schema: itemsOnly(schema), items: shared.ownItems }} />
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
