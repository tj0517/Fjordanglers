/**
 * /<hub>/preview — admin-only preview of a country hub's page built from sections (FA-7.14), the
 * pattern of /<hub>/<page>/preview: a separate route, so the public hub stays cacheable. The panel
 * (/admin/pages) links a hub page here.
 *
 * Shows the page whether it is visible or not, with its hidden sections marked. Anyone who is
 * neither an admin nor holding a signed link from the new panel (FA-A.30) gets the same 404 as a hub that does not exist, so the URL reveals
 * nothing. force-dynamic because the answer depends on the caller; noindex because it must never
 * enter the index next to the public hub; and it measures nothing — no page_view, no hub funnel
 * events, no JSON-LD.
 *
 * A static segment, so it wins over /<hub>/<page>: a page with the slug `preview` could not be
 * reached (docs/deferred-tasks.md, FA-7.14).
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getDestinationHub } from '@fa/db/queries'
import { getHubLandingPagePreview } from '@fa/db/landing-queries'
import HubPageView from '@/components/destination-hub/hub-page-view'
import { hubCrumbName } from '@/lib/seo/hub-jsonld'
import { previewAccess, type PreviewQuery } from '@/lib/cms/preview-access'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Hub preview',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default async function HubPreviewRoute({ params, searchParams }: {
  params: Promise<{ destination: string }>
  searchParams?: PreviewQuery
}) {
  const access = await previewAccess(await searchParams)
  if (access == null) notFound()

  const { destination } = await params
  const page = await getHubLandingPagePreview(destination, access.link?.grant)
  if (page == null) notFound()
  const data = await getDestinationHub(destination)
  if (data == null) notFound()

  return <HubPageView page={page} data={data} place={hubCrumbName(data.hub)} preview />
}
