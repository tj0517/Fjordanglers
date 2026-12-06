/**
 * /<hub>/<page> — a page built from sections (FA-7.01), e.g. /iceland/day-trips.
 *
 * Public and cached like the hub (ISR, revalidate 60): the read uses the anon key with no cookies,
 * so this route never reads the session. A hub that is not on the site, a page that does not exist
 * and a page with `visible = false` are the same 404 — a hidden page can be merged and deployed
 * before its content is filled. Admins see hidden pages on ./preview, never here.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getLandingPage, getPrerenderableLandingParams } from '@/lib/supabase/landing-queries'
import LandingPageView from '@/components/landing/landing-page-view'
import { landingPagePath } from '@/lib/landing/page'
import { SITE_URL } from '@/lib/site'

export const revalidate = 60

type Params = { destination: string; page: string }

export async function generateStaticParams(): Promise<Params[]> {
  return getPrerenderableLandingParams()
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { destination, page: slug } = await params
  const page = await getLandingPage(destination, slug)
  if (page == null) return {}

  const url = `${SITE_URL}${landingPagePath(page.hubSlug, page.slug)}`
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

  return <LandingPageView page={page} />
}
