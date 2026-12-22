import type { MetadataRoute } from 'next'
import { getSeasonPage } from '@fa/db/season-page'
import { createServiceClient } from '@fa/db/server'
import { SEASON_PAGE_PATH } from '@fa/db/shared/season-page/texts'
import { getBlogPosts, getOfferAddresses } from '@fa/db/queries'
import { getGuideLandingPages, getVisibleLandingPages } from '@fa/db/landing-queries'
import { landingPagePath } from '@fa/db/shared/landing/page'
import { DESTINATION_HUBS } from '@fa/db/shared/destinations'
import { SITE_URL } from '@fa/db/shared/site'
import { offerPath } from '@fa/db/shared/offer-path'
import { guideProfilePath } from '@fa/db/shared/guide-url'
import { pageMoveTargetPath, pathMoves } from '@fa/db/shared/redirects/page-moves'

export const revalidate = 3600

/**
 * `lastModified` is only ever a real modification date (FA-1.88): the row's
 * `updated_at` (a blog post's too, FA-1.83). No date → no field. Never "now" —
 * a sitemap that re-dates every URL on every fetch teaches crawlers to ignore `lastmod`.
 */
function lastModifiedFrom(date: Date | string | null | undefined): Pick<MetadataRoute.Sitemap[number], 'lastModified'> {
  if (date == null) return {}
  const d = date instanceof Date ? date : new Date(date)
  return Number.isNaN(d.getTime()) ? {} : { lastModified: d }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // ── Static pages (no real modification date → no lastModified) ────────────
  const destinationHubPages: MetadataRoute.Sitemap = DESTINATION_HUBS.map(hub => ({
    url:             `${SITE_URL}/${hub.slug}`,
    changeFrequency: 'weekly' as const,
    priority:        0.85,
  }))

  const staticPages: MetadataRoute.Sitemap = [
    { url: SITE_URL,                              changeFrequency: 'weekly',  priority: 1.00 },
    { url: `${SITE_URL}/trips`,                   changeFrequency: 'daily',   priority: 0.90 },
    { url: `${SITE_URL}/guides`,                  changeFrequency: 'daily',   priority: 0.90 },
    { url: `${SITE_URL}/blog`,                    changeFrequency: 'weekly',  priority: 0.65 },
    { url: `${SITE_URL}/for-guides`,              changeFrequency: 'monthly', priority: 0.50 },
    { url: `${SITE_URL}/legal/privacy-policy`,    changeFrequency: 'monthly', priority: 0.30 },
    { url: `${SITE_URL}/legal/terms-of-service`,  changeFrequency: 'monthly', priority: 0.30 },
    { url: `${SITE_URL}/legal/cookie-policy`,     changeFrequency: 'monthly', priority: 0.30 },
    { url: `${SITE_URL}/legal/legal-notice`,      changeFrequency: 'monthly', priority: 0.30 },
  ]

  // ── Blog posts: published rows of `blog_posts` (a draft is not listed — RLS and the query both say so) ──
  let blogPages: MetadataRoute.Sitemap = []
  try {
    blogPages = (await getBlogPosts()).map(post => ({
      url:             `${SITE_URL}/blog/${post.slug}`,
      ...lastModifiedFrom(post.updatedAt),
      changeFrequency: 'monthly' as const,
      priority:        0.65,
    }))
  } catch (err) {
    // The rest of the sitemap is still worth serving; the blog entries come back with the next fetch.
    console.error('[sitemap] blog posts unavailable:', err instanceof Error ? err.message : err)
  }

  // ── Pages built from sections (FA-7.01): visible ones only — a hidden page is a 404 ──
  let landingPages: MetadataRoute.Sitemap = []
  try {
    landingPages = (await getVisibleLandingPages()).map(page => ({
      url:             `${SITE_URL}${landingPagePath({ kind: 'page', ...page })}`,
      ...lastModifiedFrom(page.updatedAt),
      changeFrequency: 'weekly' as const,
      priority:        0.85,
    }))
  } catch (err) {
    console.error('[sitemap] landing pages unavailable:', err instanceof Error ? err.message : err)
  }

  // ── The season page (FA-7.20), while it is switched on ──
  let seasonPage: MetadataRoute.Sitemap = []
  try {
    if (await getSeasonPage() != null) seasonPage = [{ url: `${SITE_URL}${SEASON_PAGE_PATH}`, changeFrequency: 'weekly', priority: 0.8 }]
  } catch (err) {
    console.error('[sitemap] season page unavailable:', err instanceof Error ? err.message : err)
  }

  // ── Guides a visible page shows (FA-7.09): they count as "has an offer" below ──
  let guidesOnPages = new Set<string>()
  try {
    guidesOnPages = new Set(Object.keys(await getGuideLandingPages()))
  } catch (err) {
    console.error('[sitemap] guides on pages unavailable:', err instanceof Error ? err.message : err)
  }

  // ── Dynamic: active experience pages & active guides ─────────────────────
  let experiencePages: MetadataRoute.Sitemap = []
  let guidePages: MetadataRoute.Sitemap = []

  try {
    const db = createServiceClient()

    const [addresses, expRes, guideRes] = await Promise.all([
      getOfferAddresses(),
      db.from('experience_pages')
        .select('slug, updated_at, guide_id')
        .eq('status', 'active'),
      db.from('guides')
        .select('id, slug, updated_at')
        .eq('status', 'active')
        .eq('is_hidden', false),
    ])

    // An offer whose page under a hub is public redirects there (FA-A.31); that page is listed above.
    experiencePages = (expRes.data ?? []).filter(exp => offerPath(exp.slug, addresses) === `/experiences/${exp.slug}`).map(exp => ({
      url:             `${SITE_URL}/experiences/${exp.slug}`,
      ...lastModifiedFrom(exp.updated_at),
      changeFrequency: 'weekly' as const,
      priority:        0.95,
    }))

    // A profile is listed only with a slug (never a UUID) and with at least one active offer, or on a
    // visible page built from sections (FA-7.09, tj 2026-12-14) — any other profile is noindex, so it
    // stays out of the sitemap too (FA-1.86, tj D3).
    const guidesWithOffer = new Set((expRes.data ?? []).map(exp => exp.guide_id))
    guidePages = (guideRes.data ?? []).flatMap(guide => {
      const path = guideProfilePath(guide)
      if (path == null || !(guidesWithOffer.has(guide.id) || guidesOnPages.has(guide.id.toLowerCase()))) return []
      return [{
        url:             `${SITE_URL}${path}`,
        ...lastModifiedFrom(guide.updated_at),
        changeFrequency: 'weekly' as const,
        priority:        0.90,
      }]
    })
  } catch {
    // Fail silently — sitemap degrades to static pages only
  }

  // ── Moved addresses (design pass 4): an old address whose target page is visible redirects (301,
  // src/proxy.ts), so it leaves the sitemap; its target is listed with the pages above. A move whose
  // target is still hidden keeps the old address listed — it is still the live page.
  const listed = new Set(landingPages.map(p => p.url))
  const moved = new Set(pathMoves()
    .filter(m => listed.has(`${SITE_URL}${pageMoveTargetPath(m.to)}`))
    .map(m => `${SITE_URL}${m.from}`))

  return [...staticPages, ...destinationHubPages, ...seasonPage, ...landingPages, ...blogPages, ...experiencePages, ...guidePages]
    .filter(entry => !moved.has(entry.url))
}
