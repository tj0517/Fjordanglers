import { notFound } from 'next/navigation'
import { getDestinationHub, getPrerenderableHubSlugs } from '@/lib/supabase/queries'
import { getHubLandingPage } from '@/lib/supabase/landing-queries'
import { WebEventTracker } from '@/components/analytics/WebEventTracker'
import HubPageView from '@/components/destination-hub/hub-page-view'
import { SITE_URL } from '@/lib/site'
import { buildHubJsonLd, hubCrumbName } from '@/lib/seo/hub-jsonld'
import { landingFaqEntries } from '@/lib/seo/landing-jsonld'
import { serializeJsonLd } from '@/lib/seo/offer-jsonld'

export const revalidate = 60

/**
 * A country hub at `/<hub>` (FA-1.65), drawn from its page built from sections (FA-7.14): the page
 * (`landing_pages` kind 'hub') holds the words — H1, intro, SEO, photo, FAQ, the section texts — and is
 * edited in /admin/pages; the offers, guides, reviews, articles and season months are read live.
 *
 * Both reads are needed: a hub with no visible page (hidden in the panel) or a slug that is not a hub
 * is a 404. `/iceland` never gets here: it is moved to `/iceland/trips` (lib/redirects/page-moves).
 */
async function loadHub(destination: string) {
  const [page, data] = await Promise.all([getHubLandingPage(destination), getDestinationHub(destination)])
  return page == null || data == null ? null : { page, data }
}

// ─── Static params & metadata ─────────────────────────────────────────────────

// Prerendered when the hubs can be read at build time, otherwise rendered on first request and
// cached (see getPrerenderableHubSlugs).
export async function generateStaticParams() {
  return (await getPrerenderableHubSlugs()).map(destination => ({ destination }))
}

export async function generateMetadata({ params }: { params: Promise<{ destination: string }> }) {
  const { destination } = await params
  const hub = await loadHub(destination)
  if (hub == null) return {}

  const { page, data } = hub
  const ogImage = page.heroGallery[0]?.url ?? data.ogImage ?? `${SITE_URL}/brand/og-default.png`
  const url = `${SITE_URL}/${data.hub.slug}`

  return {
    title: page.metaTitle,
    description: page.metaDescription,
    alternates: { canonical: url },
    openGraph: {
      title: page.metaTitle,
      description: page.metaDescription,
      url,
      images: [{ url: ogImage, width: 1200, height: 630, alt: page.h1 }],
    },
    twitter: {
      card: 'summary_large_image' as const,
      title: page.metaTitle,
      description: page.metaDescription,
      images: [ogImage],
    },
  }
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function DestinationHubPage({
  params,
}: {
  params: Promise<{ destination: string }>
}) {
  const { destination } = await params
  const hub = await loadHub(destination)
  if (hub == null) notFound()

  const { page, data } = hub
  const jsonLd = buildHubJsonLd({ hub: data.hub, name: page.h1, faq: landingFaqEntries(page), offers: data.offers }, SITE_URL)

  // The hub carries its own navigation and footer (the 2026-11 redesign), so it lives outside the
  // (public) layout and its SiteNav / SiteFooter.
  return (
    <>
      <WebEventTracker />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd.itemList) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd.breadcrumb) }} />
      {jsonLd.faq != null && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd.faq) }} />
      )}
      <HubPageView page={page} data={data} place={hubCrumbName(data.hub)} />
    </>
  )
}
