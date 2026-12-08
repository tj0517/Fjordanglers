/**
 * /<hub>/<page>/preview/waters — the water map's geometry for the admin preview (FA-7.05): the page
 * whether visible or not. Anyone who is not an admin gets the same 404 as an unknown page (the
 * preview page's rule); the read itself checks requireAdmin() again. Never cached.
 */
import { isAdminRequest } from '@/lib/auth/guards'
import { getPreviewWaterFeatures } from '@/lib/supabase/map-waters'

export const dynamic = 'force-dynamic'

const NOT_FOUND = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } })

export async function GET(_req: Request, { params }: { params: Promise<{ destination: string; page: string }> }) {
  if (!(await isAdminRequest())) return NOT_FOUND()
  const { destination, page } = await params
  const features = await getPreviewWaterFeatures(destination, page)
  if (features == null) return NOT_FOUND()
  return Response.json(features, { headers: { 'Cache-Control': 'private, no-store' } })
}
