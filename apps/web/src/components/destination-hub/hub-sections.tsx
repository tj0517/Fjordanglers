/**
 * The country hub's blocks as section types (FA-7.14) — the look of the 2026-11 hub redesign
 * (docs/design/blog-hubs-2026-11), with the words from the section and everything else read live when
 * the page renders: the hub's offers, guides, reviews, articles, other destinations and season months
 * (packages/db/src/landing-hub.ts). Nothing live is ever stored in a section.
 *
 * Each type draws its own frame, with today's photo backgrounds, and keeps the hub funnel's markers:
 * `data-section` (trips, season, reviews — the FAQ's is set by the hub page's frame) and the anchors
 * `#trips`, `#season`, `#reviews`. A block with nothing to show draws nothing, heading included.
 *
 * The sections are async Server Components: they work on any page that uses them (the hub page, a
 * page under a hub, an offer's page), and find the page's hub from its address. `{place}` in their
 * text is the hub's name (src/lib/hubs/place.ts).
 */
import type { ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArticleCard } from '@/components/blog/article-card'
import { GuidePortraitGrid } from '@/components/site/cards'
import { Eyebrow, HeadingLink, NAVY, ON_DARK, PrimaryButton, SALMON } from '@/components/site/ui'
import s from '@/components/site/grain.module.css'
import { anglerCountryName } from '@fa/db/shared/angler-countries'
import { HUB_ARTICLES_AUTO } from '@fa/db/shared/landing/types/hub'
import type {
  HubArticlesData,
  HubDestinationsData,
  HubGuidesData,
  HubOffersData,
  HubPlanData,
  HubReviewsData,
  HubSeasonData,
} from '@fa/db/shared/landing/types/hub'
import type { SectionContext } from '@/components/landing/sections/shared'
import type { BlogPostSummary } from '@fa/db/shared/blog/post'
import { MONTH_LABELS } from '@/lib/hubs/months'
import { hubPlaceName, withPlace } from '@/lib/hubs/place'
import { hubGuidesByIds, hubLiveData, hubSlugOfPage } from '@fa/db/landing-hub'
import HubTrips from './hub-trips'
import { HubHeading } from './hub-heading'

/** Photos of the other hubs' tiles (from the mockup); a hub without one gets a navy tile. */
const HUB_TILE_PHOTOS: Partial<Record<string, string>> = {
  iceland:       '/hub/iceland.jpg',
  norway:        '/hub/norway.jpg',
  sweden:        '/hub/sweden.jpg',
  finland:       '/hub/finland.jpg',
  'new-zealand': '/hub/nzriver.jpg',
}

/** The page's hub, its name and its live data; null when the page's hub cannot be told. */
async function hubOf(pageSlug: string) {
  const slug = await hubSlugOfPage(pageSlug)
  if (slug == null) return null
  const live = await hubLiveData(slug)
  return live == null ? null : { slug, place: hubPlaceName(slug), live }
}

// ─── hub_offers ───────────────────────────────────────────────────────────────

async function HubOffersSection({ data, pageSlug }: { data: HubOffersData; pageSlug: string }) {
  const hub = await hubOf(pageSlug)
  if (hub == null) return null
  return (
    <HubTrips
      offers={hub.live.offers}
      species={hub.live.species}
      eyebrow={withPlace(data.eyebrow, hub.place)}
      heading={withPlace(data.heading, hub.place)}
    />
  )
}

// ─── hub_season ───────────────────────────────────────────────────────────────

const SEASON_COLORS = { peak: NAVY, season: '#8FB3CF', closed: '#DDD3C4' } as const
const SEASON_LABELS = { peak: 'peak', season: 'in season', closed: 'closed' } as const

/** "Brown trout, arctic char and sea trout." */
function speciesSentence(species: readonly string[]): string {
  if (species.length === 1) return `${species[0]}.`
  return `${species.slice(0, -1).join(', ')} and ${species[species.length - 1]}.`
}

async function HubSeasonSection({ data, pageSlug }: { data: HubSeasonData; pageSlug: string }) {
  const hub = await hubOf(pageSlug)
  if (hub == null) return null
  const seasonMonths = hub.live.hub.seasonMonths
  const peakMonths   = hub.live.hub.peakMonths
  if (seasonMonths.length === 0 && peakMonths.length === 0) return null

  const note = withPlace(data.body, hub.place)
  const species = hub.live.species

  return (
    <section
      id="season"
      data-section="season"
      className={`${s.blur} ${s.iceland} flex scroll-mt-24 flex-col gap-7`}
      style={{ borderRadius: 24, padding: 'clamp(24px, 4vw, 48px)' }}
    >
      <HubHeading eyebrow={withPlace(data.eyebrow, hub.place)} heading={withPlace(data.heading, hub.place)} dark size={36} />
      <div className="flex flex-col gap-5" style={{ background: 'rgba(253,250,247,.97)', borderRadius: 16, padding: 24 }}>
        {/* Below `sm` the bar keeps readable cells and scrolls sideways instead of the page. */}
        <div className="no-scrollbar overflow-x-auto" data-testid="hub-season-scroll">
          <div className="grid min-w-[480px] gap-[5px] sm:min-w-0" style={{ gridTemplateColumns: 'repeat(12, minmax(0, 1fr))' }}>
            {MONTH_LABELS.map((label, i) => {
              const m = i + 1
              const state = peakMonths.includes(m) ? 'peak' : seasonMonths.includes(m) ? 'season' : 'closed'
              return (
                <div key={label} className="flex min-w-0 flex-col items-center gap-3">
                  <span className="f-body text-[14px]" style={{ color: NAVY }}>{label}</span>
                  <span
                    role="img"
                    aria-label={`${label}: ${SEASON_LABELS[state]}`}
                    data-month-state={state}
                    className="block h-[10px] w-full"
                    style={{ borderRadius: 3, background: SEASON_COLORS[state] }}
                  />
                </div>
              )
            })}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-[10px]">
          {(['peak', 'season', 'closed'] as const).map(state => (
            <span key={state} className="f-body inline-flex items-center gap-2 text-[14px]" style={{ color: NAVY }}>
              <span aria-hidden="true" className="h-3 w-3" style={{ borderRadius: 3, background: SEASON_COLORS[state] }} />
              {state === 'peak' ? 'Peak months' : state === 'season' ? 'In season' : 'Closed'}
            </span>
          ))}
        </div>
      </div>
      {(note != null || species.length > 0) && (
        <div className="grid gap-x-12 gap-y-6" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
          {note != null && (
            <p className="f-body m-0 text-[16.5px]" style={{ lineHeight: 1.6, color: ON_DARK }}>{note}</p>
          )}
          {species.length > 0 && (
            <div className="flex flex-col gap-2">
              <Eyebrow>Target species</Eyebrow>
              <p className="f-display m-0" style={{ fontWeight: 600, fontSize: 22, lineHeight: 1.3, color: '#FFFFFF' }}>
                {speciesSentence(species)}
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

// ─── hub_guides ───────────────────────────────────────────────────────────────

/** Automatic: the guides on the hub's active offers whose profile is public (FA-1.82). Picked: those, in order. */
async function HubGuidesSection({ data, pageSlug }: { data: HubGuidesData; pageSlug: string }) {
  const hub = await hubOf(pageSlug)
  if (hub == null) return null
  const guides = data.items.length > 0
    ? await hubGuidesByIds(data.items.map(item => item.guide_id.toLowerCase()))
    : hub.live.guides
  if (guides.length === 0) return null
  const subtitle = withPlace(data.subtitle, hub.place)

  return (
    <section data-block="guides" className={`${s.blur} ${s.guide} flex flex-col gap-7`} style={{ borderRadius: 24, padding: 'clamp(20px, 4vw, 48px)' }}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="max-w-[560px]">
          <HubHeading eyebrow={withPlace(data.eyebrow, hub.place)} heading={withPlace(data.heading, hub.place)} dark>
            {subtitle != null && <p className="f-body m-0 text-[16px]" style={{ lineHeight: 1.6, color: ON_DARK }}>{subtitle}</p>}
          </HubHeading>
        </div>
        <HeadingLink href="/guides" dark>All guides</HeadingLink>
      </div>
      <GuidePortraitGrid
        guides={guides.map(guide => ({ fullName: guide.name, photo: guide.avatarUrl, base: guide.tagline, slug: guide.slug }))}
      />
    </section>
  )
}

// ─── hub_reviews ──────────────────────────────────────────────────────────────

/** The newest published review with words, else the hub's testimonial (FA-1.69). Nothing when there is none. */
async function HubReviewsSection({ pageSlug }: { data: HubReviewsData; pageSlug: string }) {
  const hub = await hubOf(pageSlug)
  if (hub == null) return null
  const review = hub.live.reviews.find(r => r.comment != null && r.comment.trim() !== '')
  const testimonial = hub.live.testimonial
  const quote = review != null
    ? { text: review.comment ?? '', who: [review.firstName, anglerCountryName(review.country)] }
    : testimonial != null
      ? { text: testimonial.quote, who: [testimonial.authorName, anglerCountryName(testimonial.authorCountry)] }
      : null
  if (quote == null) return null

  const who = quote.who.filter((part): part is string => part != null && part.trim() !== '').join(', ')

  return (
    <figure
      id="reviews"
      data-section="reviews"
      className="m-0 flex scroll-mt-24 flex-col gap-[18px]"
      style={{ background: NAVY, borderRadius: 20, padding: '44px clamp(24px, 4vw, 48px)' }}
    >
      <blockquote
        className="f-display m-0"
        style={{ fontWeight: 400, fontStyle: 'italic', fontSize: 'clamp(24px, 3vw, 30px)', lineHeight: 1.3, color: '#FFFFFF' }}
      >
        {quote.text}
      </blockquote>
      {who !== '' && (
        <figcaption className="f-body text-[15px] font-semibold" style={{ color: SALMON }}>{who}</figcaption>
      )}
    </figure>
  )
}

// ─── hub_articles ─────────────────────────────────────────────────────────────

/** Automatic: the newest published articles about the hub's countries (FA-1.90). Picked: those that are published. */
async function HubArticlesSection({ data, pageSlug, posts }: {
  data: HubArticlesData
  pageSlug: string
  posts: Record<string, BlogPostSummary> | undefined
}) {
  const hub = await hubOf(pageSlug)
  if (hub == null) return null
  const articles = data.items.length > 0
    ? data.items.flatMap(item => { const post = posts?.[item.post_id.toLowerCase()]; return post == null ? [] : [post] })
    : hub.live.articles.slice(0, HUB_ARTICLES_AUTO)
  if (articles.length === 0) return null

  return (
    <section data-block="articles">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <HubHeading eyebrow={withPlace(data.eyebrow, hub.place)} heading={withPlace(data.heading, hub.place)} />
        <HeadingLink href="/blog">{hub.place == null ? 'All articles' : `All ${hub.place} articles`}</HeadingLink>
      </div>
      <div className="grid gap-x-8 gap-y-10" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
        {articles.map(article => <ArticleCard key={article.slug} post={article} />)}
      </div>
    </section>
  )
}

// ─── hub_destinations ─────────────────────────────────────────────────────────

async function HubDestinationsSection({ data, pageSlug }: { data: HubDestinationsData; pageSlug: string }) {
  const hub = await hubOf(pageSlug)
  if (hub == null || hub.live.otherHubs.length === 0) return null

  return (
    <section data-block="destinations">
      <div className="mb-7"><HubHeading eyebrow={withPlace(data.eyebrow, hub.place)} heading={withPlace(data.heading, hub.place)} /></div>
      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))' }}>
        {hub.live.otherHubs.map(other => {
          const photo = HUB_TILE_PHOTOS[other.slug]
          return (
            <Link
              key={other.slug}
              href={`/${other.slug}`}
              className="relative flex items-end overflow-hidden"
              style={{ aspectRatio: '3 / 4', borderRadius: 16, textDecoration: 'none', background: NAVY }}
            >
              {photo != null && <Image src={photo} alt="" fill sizes="(min-width: 1024px) 230px, 50vw" className="object-cover" />}
              <span aria-hidden="true" className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(7,22,36,0) 40%, rgba(7,22,36,.78) 100%)' }} />
              <span className="relative flex flex-col gap-0.5 p-4">
                <span className="f-display text-[22px]" style={{ color: '#FFFFFF' }}>{hubPlaceName(other.slug) ?? other.h1}</span>
              </span>
            </Link>
          )
        })}
      </div>
    </section>
  )
}

// ─── hub_plan ─────────────────────────────────────────────────────────────────

/** "Plan your trip" on the fjord photo. Needs no live data — only the hub's name for `{place}`. */
async function HubPlanSection({ data, pageSlug }: { data: HubPlanData; pageSlug: string }) {
  const place = hubPlaceName(await hubSlugOfPage(pageSlug))
  const eyebrow = withPlace(data.eyebrow, place)
  const heading = withPlace(data.heading, place)
  const subtitle = withPlace(data.subtitle, place)
  const button = data.items[0] ?? null
  if (eyebrow == null && heading == null && subtitle == null && button == null) return null

  return (
    <section
      data-block="plan"
      className={`${s.blur} ${s.fjord} flex flex-wrap items-center justify-between gap-8`}
      style={{ borderRadius: 24, padding: '56px clamp(24px, 5vw, 64px)' }}
    >
      <div className="flex max-w-[620px] flex-[1_1_420px] flex-col gap-[14px]">
        {eyebrow != null && <Eyebrow>{eyebrow}</Eyebrow>}
        {heading != null && (
          <h2
            className="f-display m-0"
            style={{ fontWeight: 600, fontSize: 'clamp(30px, 4vw, 44px)', lineHeight: 1.08, letterSpacing: '-.015em', color: '#FFFFFF' }}
          >
            {heading}
          </h2>
        )}
        {subtitle != null && (
          <p className="f-body m-0 text-[17px]" style={{ lineHeight: 1.55, color: ON_DARK }}>{subtitle}</p>
        )}
      </div>
      {button != null && (
        <div className="flex flex-wrap gap-3">
          <PrimaryButton href={button.href} dark>{button.label}</PrimaryButton>
        </div>
      )}
    </section>
  )
}

// ─── Registry renderers (one `defineSection` line each in section-registry.tsx) ──────────────────

type Drawn = { node: ReactNode }

export const renderHubOffers = (data: HubOffersData, ctx: SectionContext): Drawn => ({ node: <HubOffersSection data={data} pageSlug={ctx.pageSlug} /> })
export const renderHubSeason = (data: HubSeasonData, ctx: SectionContext): Drawn => ({ node: <HubSeasonSection data={data} pageSlug={ctx.pageSlug} /> })
export const renderHubGuides = (data: HubGuidesData, ctx: SectionContext): Drawn => ({ node: <HubGuidesSection data={data} pageSlug={ctx.pageSlug} /> })
export const renderHubReviews = (data: HubReviewsData, ctx: SectionContext): Drawn => ({ node: <HubReviewsSection data={data} pageSlug={ctx.pageSlug} /> })
export const renderHubArticles = (data: HubArticlesData, ctx: SectionContext): Drawn => ({ node: <HubArticlesSection data={data} pageSlug={ctx.pageSlug} posts={ctx.refs.posts} /> })
export const renderHubDestinations = (data: HubDestinationsData, ctx: SectionContext): Drawn => ({ node: <HubDestinationsSection data={data} pageSlug={ctx.pageSlug} /> })
export const renderHubPlan = (data: HubPlanData, ctx: SectionContext): Drawn => ({ node: <HubPlanSection data={data} pageSlug={ctx.pageSlug} /> })

