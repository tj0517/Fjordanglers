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
 * All of it is drawn by components/landing/offer-landing-page, shared with the pages under a hub that
 * are linked to an offer (FA-A.31).
 * The admin preview (`preview`) draws the same page, hidden or not, and measures nothing: no
 * tracker, no JSON-LD, the funnel off (`measure={false}` through LandingPageView).
 *
 * Server component only: nothing exported from a 'use client' module is called here.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getExperienceCmsPage, getExperienceCmsPagePreview } from '@fa/db/landing-experience'
import type { PreviewGrant } from '@fa/db/cms/preview-link'
import OfferLandingPage, { offerLandingMetadata } from '@/components/landing/offer-landing-page'

/** The metadata of the live CMS look; {} when the page cannot be read (the route then draws the old look's 404 path). */
export async function cmsMetadata(slug: string, experienceId: string): Promise<Metadata> {
  const read = await getExperienceCmsPage(slug, experienceId)
  return read == null ? {} : offerLandingMetadata(read)
}

/** `grant`: the preview was opened with a signed link (FA-A.30), not an admin session. */
export default async function ExperienceCms({ slug, experienceId, preview = false, grant }: { slug: string; experienceId: string; preview?: boolean; grant?: PreviewGrant }) {
  const read = preview ? await getExperienceCmsPagePreview(slug, experienceId, grant) : await getExperienceCmsPage(slug, experienceId)
  if (read == null) notFound()
  return <OfferLandingPage read={read} preview={preview} />
}
