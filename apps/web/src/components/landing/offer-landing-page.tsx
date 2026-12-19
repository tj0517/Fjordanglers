/**
 * A page built from sections that sells one offer: the offer's CMS page at /experiences/<slug>
 * (FA-7.13) and a page under a hub linked to an offer, /<hub>/<slug> (FA-A.31). Both draw the same
 * view, with the offer's price, guides rules and inquiry form, and describe themselves the same way:
 * only the address differs, and it comes from the page (`landingPagePath`).
 *
 * Server component only: nothing exported from a 'use client' module is called here.
 */
import type { Metadata } from 'next'
import { env } from '@/lib/env'
import { SITE_URL } from '@fa/db/shared/site'
import { landingPagePath } from '@fa/db/shared/landing/page'
import { getHubCrumbForCountry } from '@fa/db/queries'
import type { ExperienceCmsPage } from '@fa/db/landing-experience'
import { WebEventTracker } from '@/components/analytics/WebEventTracker'
import { buildLandingJsonLd } from '@/lib/seo/landing-jsonld'
import { serializeJsonLd } from '@/lib/seo/offer-jsonld'
import { v2OfferJsonLd } from '@/lib/seo/v2-offer-jsonld'
import LandingPageView from './landing-page-view'
import type { OfferPageWizard } from './sections/offer-page-form'

/** The page's own address; a page with an offer always has one. */
function pathOf({ page, offer }: ExperienceCmsPage): string {
  return landingPagePath(page) ?? `/experiences/${offer.slug}`
}

export function offerLandingMetadata(read: ExperienceCmsPage): Metadata {
  const { page } = read
  const url = `${SITE_URL}${pathOf(read)}`
  const ogImage = page.heroGallery[0]?.url ?? read.v2.heroImageUrl ?? `${SITE_URL}/brand/og-default.png`
  return {
    // `absolute` when the stored title already carries the site suffix (the v1/v2 guard, FA-0.12).
    title: page.metaTitle.endsWith('| FjordAnglers') ? { absolute: page.metaTitle } : page.metaTitle,
    description: page.metaDescription,
    alternates: { canonical: url },
    openGraph: {
      title: page.metaTitle,
      description: page.metaDescription,
      url,
      type: 'website',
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

/** What the form runs on: the offer's own rules (the v2 page's `wizardPage`, without the species). */
function offerWizard({ offer, v2 }: ExperienceCmsPage): OfferPageWizard {
  return {
    experiencePageId:   offer.id,
    experienceName:     offer.name,
    country:            offer.country,
    responseSlaHours:   offer.responseSlaHours,
    licenseUrl:         v2.license?.links.find(link => link.url != null)?.url ?? null,
    minDays:            offer.minDays,
    maxDays:            offer.maxDays,
    maxAnglersPerGuide: offer.maxAnglersPerGuide,
    whatsappUrl:        `https://wa.me/${env.NEXT_PUBLIC_WHATSAPP_NUMBER}?text=${encodeURIComponent(`Hi, I am looking at ${offer.name}. Dates: ___ Anglers: ___`)}`,
  }
}

/** The preview draws the same page, hidden or not, and measures nothing: no tracker, no JSON-LD, the funnel off. */
export default async function OfferLandingPage({ read, preview = false, previewLink }: { read: ExperienceCmsPage; preview?: boolean; previewLink?: string }) {
  const path = pathOf(read)
  // The funnel and the inquiry name the page the same way: an offer page by the offer's slug, as before;
  // a page under a hub by its address without the leading slash, as every such page does.
  const offerPage = { slug: read.page.kind === 'page' ? path.slice(1) : read.offer.slug, wizard: offerWizard(read) }
  if (preview) return <LandingPageView page={read.page} preview previewLink={previewLink} offerPage={offerPage} />

  const trip = v2OfferJsonLd(read.v2, path, await getHubCrumbForCountry(read.offer.country)).trip
  const landing = buildLandingJsonLd(read.page, SITE_URL)
  return (
    <>
      <WebEventTracker country={read.offer.country} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(trip) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(landing.breadcrumb) }} />
      {landing.faq != null && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(landing.faq) }} />
      )}
      <LandingPageView page={read.page} offerPage={offerPage} />
    </>
  )
}
