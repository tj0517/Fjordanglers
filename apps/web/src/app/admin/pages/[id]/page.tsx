import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { env } from '@/lib/env'
import { getLandingPageForAdmin } from '@fa/db/landing-admin'
import { getPageCalendarChoice, listSharedSectionOptions } from '@fa/db/landing-shared'
import { sharingRefusal } from '@/lib/landing/shared-section-types'
import { landingPagePath, type LandingSection } from '@fa/db/shared/landing/page'
import { pagePhotoLibrary } from '@/lib/landing/editor'
import { sectionSchema, sectionTypeLabel, sectionTypeOptions } from '@fa/db/shared/landing/section-types'
import { LandingEditorProvider } from '@/components/admin/landing/editor-context'
import { LandingPageForm } from '@/components/admin/landing/page-form'
import { LandingSectionList } from '@/components/admin/landing/section-list'
import { PageCalendarChoice } from '@/components/admin/landing/page-calendar-choice'
import { requireAdminPage } from '@/lib/auth/admin-page'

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

/** /admin/pages/<id> (FA-7.02): the page's fields, then its sections. */
export default async function EditLandingPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage()

  const { id } = await params
  const page = await getLandingPageForAdmin(id)
  if (page == null) notFound()
  // FA-7.11: the address by kind; null only for a page whose address cannot be built (no links then).
  const path = landingPagePath(page)
  const label = path ?? page.h1
  const [sharedOptions, calendars] = await Promise.all([listSharedSectionOptions(), getPageCalendarChoice(page)])
  const sharedName = new Map(sharedOptions.map(o => [o.id, o.name]))

  return (
    <LandingEditorProvider pageId={page.id} supabaseUrl={env.NEXT_PUBLIC_SUPABASE_URL} library={pagePhotoLibrary(page)}>
      <div className="px-4 sm:px-6 lg:px-10 py-6 lg:py-10 max-w-[1100px]">
        <div className="flex items-center gap-2 mb-8">
          <Link href="/admin" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Admin</Link>
          <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
          <Link href="/admin/pages" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Pages</Link>
          <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
          <span className="text-xs f-body font-semibold" style={{ color: '#0A2E4D' }}>{label}</span>
        </div>

        <div className="flex items-start justify-between gap-4 flex-wrap mb-8">
          <div>
            <h1 className="text-[#0A2E4D] text-xl font-bold f-display mb-1">Edit page</h1>
            <p className="text-sm f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>
              {label} — {page.visible ? 'public' : 'hidden: the public gets a 404'}
            </p>
          </div>
          <div className="flex gap-3">
            {path != null && (
              <Link href={`${path}/preview`} target="_blank" className="inline-flex items-center gap-1 text-sm f-body underline" style={{ color: '#0A2E4D' }}>
                Preview <ExternalLink size={12} />
              </Link>
            )}
            <Link href={`/admin/pages/${page.id}/waters`} className="inline-flex items-center gap-1 text-sm f-body underline" style={{ color: '#0A2E4D' }}>
              Waters on the map
            </Link>
            <Link href="/admin/pages/shared" className="inline-flex items-center gap-1 text-sm f-body underline" style={{ color: '#0A2E4D' }}>
              Shared sections
            </Link>
            {page.visible && path != null && (
              <Link href={path} target="_blank" className="inline-flex items-center gap-1 text-sm f-body underline" style={{ color: '#0A2E4D' }}>
                Live page <ExternalLink size={12} />
              </Link>
            )}
          </div>
        </div>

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
              }}
            />
          </section>
        </div>
      </div>
    </LandingEditorProvider>
  )
}
