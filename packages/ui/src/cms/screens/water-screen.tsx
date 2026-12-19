import Link from 'next/link'
import { notFound } from 'next/navigation'
import { env } from '@fa/db/env'
import { getLandingPageForAdmin, listLandingRefOptions } from '@fa/db/landing-admin'
import { getMapWaterForAdmin, listPageWatersForAdmin } from '@fa/db/map-waters'
import { landingPagePath } from '@fa/db/shared/landing/page'
import { pagePhotoLibrary } from '@fa/db/shared/landing/editor'
import { LandingEditorProvider } from '../editor-context'
import { MapWaterForm } from '../map-water-form'
import { Crumbs } from '../crumbs'
import type { CmsLinks } from '../links'

/** <pages>/<id>/waters/<waterId> (FA-7.05): one water's shown name, description, photos and guides. */
export async function WaterScreen({ links, id, waterId }: { links: CmsLinks; id: string; waterId: string }) {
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
        <Crumbs links={links} steps={[{ label: path, href: `${links.pages}/${page.id}` }, { label: 'Waters on the map', href: `${links.pages}/${page.id}/waters` }]} here={water.name} />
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
