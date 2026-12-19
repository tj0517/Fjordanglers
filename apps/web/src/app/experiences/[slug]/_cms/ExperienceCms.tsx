/**
 * /experiences/[slug] — the CMS look (FA-7.13): the offer's page built from sections, drawn when the
 * switch in the panel is on "new" (`landing_pages.visible` of the offer's page — docs/tasks/_cms-tory.md).
 *
 * Same address, same canonical and one sitemap entry as v1/v2; the offer stays the source of price,
 * guides and inquiries (`getExperienceCmsPage` fills them in at render). Parity with v2:
 *   - metadata from the page's SEO fields: title, description, canonical, Open Graph, Twitter;
 *   - JSON-LD: the offer block (the v2 builder, from the offer) + BreadcrumbList and FAQPage (the
 *     section pages' builder, from the page — the FAQ the visitor sees);
 *   - `page_view` (WebEventTracker), the funnel as `page_version` 3, the forms' events and the Ads
 *     conversion (LandingPageView with `offerPage`).
 * The admin preview (`preview`) draws the same page, hidden or not, and measures nothing: no
 * tracker, no JSON-LD, the funnel off (`measure={false}` through LandingPageView).
 *
 * Server component only: nothing exported from a 'use client' module is called here.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { env } from '@/lib/env'
import { SITE_URL } from '@fa/db/shared/site'
import { getHubCrumbForCountry } from '@fa/db/queries'
import { getExperienceCmsPage, getExperienceCmsPagePreview, type ExperienceCmsPage } from '@fa/db/landing-experience'
import type { PreviewGrant } from '@fa/db/cms/preview-link'
import LandingPageView from '@/components/landing/landing-page-view'
import { WebEventTracker } from '@/components/analytics/WebEventTracker'
import { buildLandingJsonLd } from '@/lib/seo/landing-jsonld'
import { serializeJsonLd } from '@/lib/seo/offer-jsonld'
import { v2OfferJsonLd } from '@/lib/seo/v2-offer-jsonld'
import type { OfferPageWizard } from '@/components/landing/sections/offer-page-form'

/** The metadata of the live CMS look; {} when the page cannot be read (the route then draws the old look's 404 path). */
export async function cmsMetadata(slug: string, experienceId: string): Promise<Metadata> {
  const read = await getExperienceCmsPage(slug, experienceId)
  if (read == null) return {}
  const { page } = read
  const url = `${SITE_URL}/experiences/${slug}`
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

/** `grant`: the preview was opened with a signed link (FA-A.30), not an admin session. */
export default async function ExperienceCms({ slug, experienceId, preview = false, grant }: { slug: string; experienceId: string; preview?: boolean; grant?: PreviewGrant }) {
  const read = preview ? await getExperienceCmsPagePreview(slug, experienceId, grant) : await getExperienceCmsPage(slug, experienceId)
  if (read == null) notFound()

  const offerPage = { slug, wizard: offerWizard(read) }
  if (preview) return <LandingPageView page={read.page} preview offerPage={offerPage} />

  const trip = v2OfferJsonLd(read.v2, slug, await getHubCrumbForCountry(read.offer.country)).trip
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
