/**
 * /2027/preview — the season page before it is switched on, for an admin or the holder of the panel's
 * signed link (FA-A.30). Anyone else gets the 404 of a page that does not exist. It measures nothing.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getSeasonPagePreview } from '@fa/db/season-page'
import { SeasonPageView } from '@/components/season-page/season-page-view'
import { previewAccess, type PreviewQuery } from '@/lib/cms/preview-access'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Preview', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default async function SeasonPagePreview({ searchParams }: { searchParams: PreviewQuery }) {
  const access = await previewAccess(await searchParams)
  if (access == null) notFound()
  const texts = await getSeasonPagePreview(access.link?.grant)
  if (texts == null) notFound()
  return <SeasonPageView texts={texts} />
}
