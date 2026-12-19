/**
 * /<hub>/<page>/waters — the geometry of a visible page's waters (FA-7.05), as GeoJSON, fetched by
 * the water map once it scrolls near. Kept out of the page's HTML so the first load stays small.
 * Public and cached like the page (anon key, landing cache tag; every panel save expires it).
 * A hidden or unknown page is a 404, as the page itself.
 */
import { getLandingPageWaterFeatures } from '@/lib/supabase/map-waters'

export const revalidate = 60

export async function GET(_req: Request, { params }: { params: Promise<{ destination: string; page: string }> }) {
  const { destination, page } = await params
  const features = await getLandingPageWaterFeatures(destination, page)
  if (features == null) return new Response('Not found', { status: 404 })
  return Response.json(features)
}
