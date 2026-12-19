/**
 * /<hub>/<page>/preview/waters — the water map's geometry for the admin preview (FA-7.05): the page
 * whether visible or not. Anyone who is not an admin gets the same 404 as an unknown page (the
 * preview page's rule); the read itself checks the admin or the
 * preview link (FA-A.30) again. Never cached.
 */
import { getPreviewWaterFeatures } from '@fa/db/map-waters'
import { previewAccess } from '@/lib/cms/preview-access'

export const dynamic = 'force-dynamic'

const NOT_FOUND = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } })

export async function GET(req: Request, { params }: { params: Promise<{ destination: string; page: string }> }) {
  const access = await previewAccess(Object.fromEntries(new URL(req.url).searchParams))
  if (access == null) return NOT_FOUND()
  const { destination, page } = await params
  const features = await getPreviewWaterFeatures(destination, page, access.link?.grant)
  if (features == null) return NOT_FOUND()
  return Response.json(features, { headers: { 'Cache-Control': 'private, no-store' } })
}
