import Link from 'next/link'
import { notFound } from 'next/navigation'
import { env } from '@/lib/env'
import { getLandingPageForAdmin, listLandingRefOptions } from '@fa/db/landing-admin'
import { getMapWaterForAdmin, listPageWatersForAdmin } from '@fa/db/map-waters'
import { landingPagePath } from '@fa/db/shared/landing/page'
import { pagePhotoLibrary } from '@/lib/landing/editor'
import { LandingEditorProvider } from '@/components/admin/landing/editor-context'
import { MapWaterForm } from '@/components/admin/landing/map-water-form'
import { requireAdminPage } from '@/lib/auth/admin-page'

/** /admin/pages/<id>/waters/<waterId> (FA-7.05): one water's shown name, description, photos and guides. */
export default async function MapWaterRoute({ params }: { params: Promise<{ id: string; waterId: string }> }) {
  await requireAdminPage()

  const { id, waterId } = await params
  const page = await getLandingPageForAdmin(id)
  if (page == null || !/^[0-9a-f-]{36}$/i.test(waterId)) notFound()
  const water = await getMapWaterForAdmin(page.id, waterId)
  if (water == null || !water.onPage) notFound()
  const [refOptions, onPage] = await Promise.all([listLandingRefOptions(), listPageWatersForAdmin(page.id)])
  const path = landingPagePath(page) ?? page.h1
  const library = [...pagePhotoLibrary(page), ...water.photos.map(p => ({ path: p.path, alt: p.alt }))]

  return (
    <LandingEditorProvider pageId={page.id} supabaseUrl={env.NEXT_PUBLIC_SUPABASE_URL} library={library} refOptions={refOptions}>
      <div className="px-4 sm:px-6 lg:px-10 py-6 lg:py-10 max-w-[760px]">
        <div className="flex items-center gap-2 mb-8 flex-wrap">
          <Link href="/admin" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Admin</Link>
          <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
          <Link href="/admin/pages" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Pages</Link>
          <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
          <Link href={`/admin/pages/${page.id}`} className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>{path}</Link>
          <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
          <Link href={`/admin/pages/${page.id}/waters`} className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Waters on the map</Link>
          <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
          <span className="text-xs f-body font-semibold" style={{ color: '#0A2E4D' }}>{water.name}</span>
        </div>
        <h1 className="text-[#0A2E4D] text-xl font-bold f-display mb-1">{water.name}</h1>
        <p className="text-sm f-body mb-8" style={{ color: 'rgba(10,46,77,0.5)' }}>
          OpenStreetMap: {water.osmName} ({water.osmRef}) · shape fixed when it was added
        </p>
        <MapWaterForm
          key={water.id}
          waterId={water.id}
          alsoOn={onPage.find(w => w.id === water.id)?.alsoOn ?? []}
          initial={{ name: water.name, description: water.description, photos: water.photos, guideIds: water.guideIds }}
        />
      </div>
    </LandingEditorProvider>
  )
}
