/**
 * /<hub>/preview — admin-only preview of a country hub's page built from sections (FA-7.14), the
 * pattern of /<hub>/<page>/preview: a separate route, so the public hub stays cacheable. The panel
 * (/admin/pages) links a hub page here.
 *
 * Shows the page whether it is visible or not, with its hidden sections marked. Anyone who is not an
 * admin (anonymous included) gets the same 404 as a hub that does not exist, so the URL reveals
 * nothing. force-dynamic because the answer depends on the caller; noindex because it must never
 * enter the index next to the public hub; and it measures nothing — no page_view, no hub funnel
 * events, no JSON-LD.
 *
 * A static segment, so it wins over /<hub>/<page>: a page with the slug `preview` could not be
 * reached (docs/deferred-tasks.md, FA-7.14).
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { isAdminRequest } from '@/lib/auth/guards'
import { getDestinationHub } from '@/lib/supabase/queries'
import { getHubLandingPagePreview } from '@/lib/supabase/landing-queries'
import HubPageView from '@/components/destination-hub/hub-page-view'
import { hubCrumbName } from '@/lib/seo/hub-jsonld'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Hub preview',
  robots: { index: false, follow: false },
}

export default async function HubPreviewRoute({ params }: { params: Promise<{ destination: string }> }) {
  if (!(await isAdminRequest())) notFound()

  const { destination } = await params
  const page = await getHubLandingPagePreview(destination)
  if (page == null) notFound()
  const data = await getDestinationHub(destination)
  if (data == null) notFound()

  return <HubPageView page={page} data={data} place={hubCrumbName(data.hub)} preview />
}
