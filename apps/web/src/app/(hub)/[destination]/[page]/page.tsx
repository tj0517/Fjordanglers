/**
 * /<hub>/<page> — a page built from sections (FA-7.01), e.g. /iceland/day-trips.
 *
 * Public and cached like the hub (ISR, revalidate 60): the read uses the anon key with no cookies,
 * so this route never reads the session. A hub that is not on the site, a page that does not exist
 * and a page with `visible = false` are the same 404 — a hidden page can be merged and deployed
 * before its content is filled. Admins see hidden pages on ./preview, never here.
 *
 * Only this route measures and describes itself (tj 2026-12-14, before the IS ads campaign): the
 * `page_view` beacon (as on the hub and /experiences/*), the forms' web_events and the Ads
 * conversion (LandingPageView's `measure`), and the JSON-LD — BreadcrumbList, plus FAQPage when a
 * FAQ section is visible (lib/seo/landing-jsonld). The preview does none of it.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getLandingPage, getPrerenderableLandingParams } from '@fa/db/landing-queries'
import { getLinkedPageOffer } from '@fa/db/landing-experience'
import OfferLandingPage, { offerLandingMetadata } from '@/components/landing/offer-landing-page'
import LandingPageView from '@/components/landing/landing-page-view'
import { landingPagePath } from '@fa/db/shared/landing/page'
import { SITE_URL } from '@fa/db/shared/site'
import { WebEventTracker } from '@/components/analytics/WebEventTracker'
import { hubCountry } from '@/components/landing/sections/shared'
import { buildLandingJsonLd } from '@/lib/seo/landing-jsonld'
import { serializeJsonLd } from '@/lib/seo/offer-jsonld'

export const revalidate = 60

type Params = { destination: string; page: string }

export async function generateStaticParams(): Promise<Params[]> {
  return getPrerenderableLandingParams()
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { destination, page: slug } = await params
  const page = await getLandingPage(destination, slug)
  if (page == null) return {}
  if (page.experienceId != null) {
    const read = await getLinkedPageOffer(page)
    return read == null ? {} : offerLandingMetadata(read)
  }

  const path = landingPagePath(page)
  if (path == null) return {}
  const url = `${SITE_URL}${path}`
  const ogImage = page.heroGallery[0]?.url ?? `${SITE_URL}/brand/og-default.png`
  return {
    title: page.metaTitle,
    description: page.metaDescription,
    alternates: { canonical: url },
    openGraph: {
      title: page.metaTitle,
      description: page.metaDescription,
      url,
      images: [{ url: ogImage, alt: page.heroGallery[0]?.alt || page.h1 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: page.metaTitle,
      description: page.metaDescription,
      images: [ogImage],
    },
  }
}

export default async function LandingPageRoute({ params }: { params: Promise<Params> }) {
  const { destination, page: slug } = await params
  const page = await getLandingPage(destination, slug)
  if (page == null) notFound()
  // A page linked to an offer (FA-A.31) is drawn with that offer, and is gone with it.
  if (page.experienceId != null) {
    const read = await getLinkedPageOffer(page)
    if (read == null) notFound()
    return <OfferLandingPage read={read} />
  }

  const jsonLd = buildLandingJsonLd(page, SITE_URL)
  return (
    <>
      <WebEventTracker country={hubCountry(`${page.hubSlug}/${page.slug}`) ?? undefined} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd.breadcrumb) }} />
      {jsonLd.faq != null && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd.faq) }} />
      )}
      <LandingPageView page={page} />
    </>
  )
}
