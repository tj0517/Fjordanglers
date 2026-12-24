import type { ReactNode } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { env } from '@fa/db/env'
import { getLandingPageForAdmin, sectionsWithNoGuide, type AdminLandingPage } from '@fa/db/landing-admin'
import { getPageCalendarChoice, listSharedSectionOptions } from '@fa/db/landing-shared'
import { sharingRefusal } from '@fa/db/shared/landing/shared-section-types'
import { landingPagePath, type LandingSection } from '@fa/db/shared/landing/page'
import { isTripRegionPage } from '@fa/db/shared/trips/trip-regions'
import { pagePhotoLibrary } from '@fa/db/shared/landing/editor'
import { sectionSchema, sectionTypeLabel, sectionTypeOptions } from '@fa/db/shared/landing/section-types'
import { LandingEditorProvider } from '../editor-context'
import { LandingPageForm } from '../page-form'
import { LandingSectionList } from '../section-list'
import { PageCalendarChoice } from '../page-calendar-choice'
import { Crumbs } from '../crumbs'
import { previewHref, type CmsLinks } from '../links'

/**
 * Would the page draw this section? Its type's schema over its content — on a `page` page the panel's
 * stricter one (an empty "Your guides" draws nothing there, so it is flagged as before).
 */
function renders(s: LandingSection, kind: string | undefined): boolean {
  const schema = sectionSchema(s.type, kind)
  return schema != null && schema.safeParse({
    eyebrow: s.eyebrow, heading: s.heading, subtitle: s.subtitle, body: s.body, photos: s.photos, items: s.items,
    form_texts: s.formTexts ?? {},
  }).success
}

/** <pages>/<id> (FA-7.02): the page's fields, then its sections. */
export async function PageScreen({ links, id, state, controls }: {
  links: CmsLinks
  id: string
  /** What to say about the page instead of public / hidden — an offer's page is never simply hidden. */
  state?: (page: AdminLandingPage) => string
  /** The new panel's own controls, under the header. */
  controls?: (page: AdminLandingPage) => ReactNode
}) {
  const page = await getLandingPageForAdmin(id)
  if (page == null) notFound()
  // FA-7.11: the address by kind; null only for a page whose address cannot be built (no links then).
  const path = landingPagePath(page)
  const label = path ?? page.h1
  const preview = previewHref(links, { id: page.id, path })
  const [sharedOptions, calendars, noGuide] = await Promise.all([listSharedSectionOptions(), getPageCalendarChoice(page), sectionsWithNoGuide(page)])
  const sharedName = new Map(sharedOptions.map(o => [o.id, o.name]))

  return (
    <LandingEditorProvider pageId={page.id} supabaseUrl={env.NEXT_PUBLIC_SUPABASE_URL} library={pagePhotoLibrary(page)}>
      <div className="px-4 sm:px-6 lg:px-10 py-6 lg:py-10 max-w-[1100px]">
        <Crumbs links={links} here={label} />

        <div className="flex items-start justify-between gap-4 flex-wrap mb-8">
          <div>
            <h1 className="text-[#0A2E4D] text-xl font-bold f-display mb-1">Edit page</h1>
            <p className="text-sm f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>
              {label} — {state != null ? state(page) : page.visible ? 'public' : 'hidden: the public gets a 404'}
            </p>
          </div>
          <div className="flex gap-3">
            {preview != null && (
              <a href={preview} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm f-body underline" style={{ color: '#0A2E4D' }}>
                Preview <ExternalLink size={12} />
              </a>
            )}
            <Link href={`${links.pages}/${page.id}/waters`} className="inline-flex items-center gap-1 text-sm f-body underline" style={{ color: '#0A2E4D' }}>
              Waters on the map
            </Link>
            <Link href={`${links.pages}/shared`} className="inline-flex items-center gap-1 text-sm f-body underline" style={{ color: '#0A2E4D' }}>
              Shared sections
            </Link>
            {page.visible && page.redirectsTo == null && path != null && (
              <Link href={`${links.site}${path}`} target="_blank" className="inline-flex items-center gap-1 text-sm f-body underline" style={{ color: '#0A2E4D' }}>
                Live page <ExternalLink size={12} />
              </Link>
            )}
          </div>
        </div>

        {controls?.(page)}

        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section aria-labelledby="sections-heading" className="lg:order-2">
            <h2 id="sections-heading" className="text-[#0A2E4D] text-lg font-bold f-display mb-4">Sections</h2>
            <LandingSectionList
              pageId={page.id}
              types={sectionTypeOptions()}
              sharedOptions={sharedOptions.map(o => ({ id: o.id, name: o.name, typeLabel: sectionTypeLabel(o.type) }))}
              sections={page.sections.map(s => ({
                id: s.id,
                typeLabel: sectionTypeLabel(s.type),
                heading: s.heading,
                background: s.background,
                visible: s.visible,
                renders: renders(s, page.kind),
                noGuide: noGuide.includes(s.id),
                shared: s.sharedSectionId != null ? { id: s.sharedSectionId, name: sharedName.get(s.sharedSectionId) ?? 'Shared section' } : null,
                shareable: sharingRefusal(s.type) == null,
              }))}
            />
            {calendars != null && (
              <div className="mt-10">
                <PageCalendarChoice pageId={page.id} hubSlug={page.hubSlug} options={calendars.options} chosen={calendars.chosen} />
              </div>
            )}
          </section>
          <section aria-labelledby="page-heading" className="lg:order-1">
            <h2 id="page-heading" className="text-[#0A2E4D] text-lg font-bold f-display mb-4">Page</h2>
            <LandingPageForm
              pageId={page.id}
              experienceId={page.kind === 'experience' ? page.experienceId ?? null : null}
              visibleIn={page.kind !== 'page' ? 'form' : links.offerSwitch == null ? 'page' : page.experienceId != null ? 'new-panel' : 'form'}
              redirectPath={links.offerSwitch == null ? page.redirectsTo?.path : undefined}
              isRegionPage={isTripRegionPage(page.hubSlug, page.slug, page.kind ?? 'page')}
              initial={{
                metaTitle: page.metaTitle,
                metaDescription: page.metaDescription,
                h1: page.h1,
                heroDescription: page.heroDescription ?? '',
                heroGallery: page.heroGallery.map(p => ({ path: p.path, alt: p.alt, focus: p.focus })),
                ctaLabel: page.cta?.label ?? '',
                ctaHref: page.cta?.href ?? '',
                cta2Label: page.cta2?.label ?? '',
                cta2Href: page.cta2?.href ?? '',
                backHref: page.backHref ?? '',
                heroStyle: page.heroStyle ?? 'gallery',
                visible: page.visible,
                showOnTripsMap: page.showOnTripsMap ?? false,
              }}
            />
          </section>
        </div>
      </div>
    </LandingEditorProvider>
  )
}
