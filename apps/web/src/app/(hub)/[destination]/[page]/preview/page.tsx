/**
 * /<hub>/<page>/preview — admin-only preview of a page built from sections (FA-7.01), the FA-1.52
 * pattern: a separate route, so the public page stays cacheable.
 *
 * Shows the page whether it is visible or not, with its hidden sections marked. The route checks
 * the session itself — anyone who is neither an admin nor holding a signed link from the new panel (FA-A.30) gets the same 404 as a page
 * that does not exist, so the URL reveals nothing. force-dynamic because the answer depends on the
 * caller; noindex because it must never enter the index next to the public page.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getLandingPagePreview } from '@fa/db/landing-queries'
import { getLinkedPageOffer } from '@fa/db/landing-experience'
import OfferLandingPage from '@/components/landing/offer-landing-page'
import LandingPageView from '@/components/landing/landing-page-view'
import { previewAccess, type PreviewQuery } from '@/lib/cms/preview-access'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Page preview',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default async function LandingPagePreviewRoute({
  params,
  searchParams,
}: {
  params: Promise<{ destination: string; page: string }>
  searchParams?: PreviewQuery
}) {
  const access = await previewAccess(await searchParams)
  if (access == null) notFound()

  const { destination, page: slug } = await params
  const page = await getLandingPagePreview(destination, slug, access.link?.grant)
  if (page == null) notFound()

  // With its offer while that is active; the page of an offer that is not active yet shows its own content.
  const read = await getLinkedPageOffer(page)
  if (read != null) return <OfferLandingPage read={read} preview previewLink={access.link?.token} />
  return <LandingPageView page={page} preview previewLink={access.link?.token} />
}
