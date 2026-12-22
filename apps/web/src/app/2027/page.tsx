import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getSeasonPage } from '@fa/db/season-page'
import { SITE_URL } from '@fa/db/shared/site'
import { SEASON_PAGE_PATH } from '@fa/db/shared/season-page/texts'
import { WebEventTracker } from '@/components/analytics/WebEventTracker'
import { SeasonPageView } from '@/components/season-page/season-page-view'

/** One small row per visit, so a saved text is live at once and the crew block ends on its day. Hidden in the panel: 404. */
export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const texts = await getSeasonPage()
  if (texts == null) return {}
  const url = `${SITE_URL}${SEASON_PAGE_PATH}`
  const shared = { title: texts.metaTitle, description: texts.metaDescription }
  const image = `${SITE_URL}/season/2027-hero.jpg`
  return {
    ...shared,
    alternates: { canonical: url },
    openGraph: { ...shared, url, images: [{ url: image, width: 1715, height: 1080, alt: texts.metaTitle }] },
    twitter: { card: 'summary_large_image', ...shared, images: [image] },
  }
}

export default async function SeasonPage() {
  const texts = await getSeasonPage()
  if (texts == null) notFound()
  return (
    <>
      <WebEventTracker />
      <SeasonPageView texts={texts} />
    </>
  )
}
