import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getLandingPageForAdmin } from '@fa/db/landing-admin'
import { listPageWatersForAdmin } from '@fa/db/map-waters'
import { landingPagePath } from '@fa/db/shared/landing/page'
import { PageWaters } from '@/components/admin/landing/page-waters'
import { requireAdminPage } from '@/lib/auth/admin-page'

/** /admin/pages/<id>/waters (FA-7.05): the waters on the page's water map — add from the OSM catalog, order, remove. */
export default async function PageWatersRoute({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage()

  const { id } = await params
  const page = await getLandingPageForAdmin(id)
  if (page == null) notFound()
  const waters = await listPageWatersForAdmin(page.id)
  const path = landingPagePath(page) ?? page.h1
  const hasPortraits = page.sections.some(s => s.type === 'guide_portraits')

  return (
    <div className="px-4 sm:px-6 lg:px-10 py-6 lg:py-10 max-w-[900px]">
      <div className="flex items-center gap-2 mb-8">
        <Link href="/admin" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Admin</Link>
        <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        <Link href="/admin/pages" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Pages</Link>
        <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        <Link href={`/admin/pages/${page.id}`} className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>{path}</Link>
        <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        <span className="text-xs f-body font-semibold" style={{ color: '#0A2E4D' }}>Waters on the map</span>
      </div>
      <h1 className="text-[#0A2E4D] text-xl font-bold f-display mb-1">Waters on the map</h1>
      <p className="text-sm f-body mb-8" style={{ color: 'rgba(10,46,77,0.5)' }}>
        {path} — the map and the water cards are drawn in “Your guides”, in this order.
        {!hasPortraits && ' This page has no “Your guides” section, so it shows no map yet.'}
      </p>
      <PageWaters
        pageId={page.id}
        waters={waters.map(w => ({
          id: w.id, name: w.name, osmName: w.osmName, osmRef: w.osmRef, kind: w.kind,
          hasDescription: w.description != null && w.description.trim() !== '',
          photoCount: w.photoCount, guideCount: w.guideCount, alsoOn: w.alsoOn,
        }))}
      />
    </div>
  )
}
