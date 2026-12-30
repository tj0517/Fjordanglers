import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { notFound, permanentRedirect } from 'next/navigation'
import { getGuide, type GuideWithImages } from '@fa/db/queries'
import { getGuideTrips, type GuideTrip } from '@fa/db/guide-trips'
import { ExperienceGallery } from '@/components/trips/experience-gallery'
import { avatarImg } from '@/lib/image'
import { getLandscapeUrl } from '@/lib/landscapes'
import { SITE_URL } from '@fa/db/shared/site'
import { guideProfilePath } from '@fa/db/shared/guide-url'
import { movedGuideTarget } from '@/lib/guide-redirects'
import { GUIDE_FAQ } from '@/lib/guide-faq'
import { buildFaqPageJsonLd } from '@/lib/seo/faq-jsonld'
import { serializeJsonLd } from '@/lib/seo/offer-jsonld'
import { FaqList } from '@/components/site/faq'
import { PhotoHero } from '@/components/site/photo-hero'
import { TripCard } from '@/components/site/trip-card'
import { Eyebrow, INK, NAVY, ON_DARK, SALMON, guideFirstName, initials } from '@/components/site/ui'
import s from '@/components/site/grain.module.css'

/**
 * /guides/[id] — the guide profile: the photo hero, then About, Photos, FAQ and Trips, and nothing else
 * (tj, 2026-12-30). Every guide gets the same four. No contact, no link out of the site and no
 * rating: a guide is booked through a trip page. A section without data is not drawn.
 */

// ─── MICRO-COMPONENTS ─────────────────────────────────────────────────────────

/** Eyebrow, h2 and the section's content. */
function Section({ eyebrow, title, id, testId, children }: {
  eyebrow: string; title: string; id?: string; testId: string; children: ReactNode
}) {
  return (
    <section id={id} data-section={testId} className="flex scroll-mt-24 flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 className="f-display" style={{ margin: 0, fontWeight: 700, fontSize: 30, lineHeight: 1.12, letterSpacing: '-.01em', color: NAVY }}>{title}</h2>
      </div>
      {children}
    </section>
  )
}

/** The guide's photo, or their initials on navy. */
function Avatar({ guide, size, radius, border }: { guide: GuideWithImages; size: number; radius: number | string; border: string }) {
  return (
    <span
      className="f-display relative flex flex-none items-center justify-center overflow-hidden"
      style={{ width: size, height: size, borderRadius: radius, border, background: NAVY, color: SALMON, fontWeight: 700, fontSize: Math.round(size / 3) }}
    >
      {guide.avatar_url != null
        ? <Image src={avatarImg(guide.avatar_url) ?? guide.avatar_url} alt={guide.full_name} fill sizes={`${size}px`} className="object-cover" />
        : <span aria-hidden="true">{initials(guide.full_name)}</span>}
    </span>
  )
}

/** The trips on this profile. A failed read = none: noindex and no Trips section, never a 500. */
async function tripsOf(guideId: string): Promise<GuideTrip[]> {
  try {
    return (await getGuideTrips())[guideId.toLowerCase()] ?? []
  } catch (err) {
    console.error('[guide profile] trips unavailable:', err instanceof Error ? err.message : err)
    return []
  }
}

// ─── METADATA ─────────────────────────────────────────────────────────────────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const guide = await getGuide(id)
  if (guide == null) return {}
  const profilePath = guideProfilePath(guide)
  // A profile with no trip is thin content → noindex (tj D3). One without a slug has no canonical URL
  // to point at, so it is noindex as well and carries no canonical.
  const indexable = profilePath != null && (await tripsOf(guide.id)).length > 0
  const desc = `Fish with ${guide.full_name} — verified local fishing guide in ${guide.country}. ${guide.fish_expertise?.slice(0, 3).join(', ') ?? 'Salmon, sea trout & more'}. Book via FjordAnglers.`
  const ogTitle = `${guide.full_name} — Fishing Guide in ${guide.country} | FjordAnglers`
  const ogImages = guide.cover_url != null
    ? [{ url: guide.cover_url, width: 1200, height: 630, alt: `${guide.full_name} — fishing guide in ${guide.country}` }]
    : []
  return {
    title: `${guide.full_name} — Fishing Guide in ${guide.country}`,
    description: desc,
    ...(indexable ? {} : { robots: { index: false } }),
    ...(profilePath != null ? { alternates: { canonical: `${SITE_URL}${profilePath}` } } : {}),
    openGraph: {
      title: ogTitle,
      description: desc,
      ...(profilePath != null ? { url: `${SITE_URL}${profilePath}` } : {}),
      images: ogImages,
    },
    twitter: {
      card: 'summary_large_image' as const,
      title: ogTitle,
      description: desc,
      images: guide.cover_url != null ? [guide.cover_url] : [],
    },
  }
}

// ─── PAGE ─────────────────────────────────────────────────────────────────────

export default async function GuideProfilePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  // A retired duplicate or an old address redirects to the profile that answers now. This runs before the
  // lookup below, which 404s for hidden / inactive rows (FA-1.86, D2).
  const mergedInto = movedGuideTarget(id)
  if (mergedInto != null) {
    const target = await getGuide(mergedInto)
    const targetPath = target != null ? guideProfilePath(target) : null
    if (targetPath != null && targetPath !== `/guides/${id.toLowerCase()}`) permanentRedirect(targetPath)
  }

  // Fetch guide first — needed to resolve slug → UUID before fetching experiences
  const guide = await getGuide(id)

  if (guide == null) notFound()

  // Redirect UUID URLs to slug URLs permanently (SEO: slug carries keyword value)
  const profilePath = guideProfilePath(guide)
  if (UUID_RE.test(id) && profilePath != null) {
    permanentRedirect(profilePath)
  }

  const trips = await tripsOf(guide.id)
  const profileUrl = profilePath != null ? `${SITE_URL}${profilePath}` : null

  const background = guide.landscape_url ?? guide.cover_url ?? getLandscapeUrl(guide.country, guide.id)

  const personSchema = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: guide.full_name,
    ...(guide.bio != null ? { description: guide.bio } : {}),
    ...(guide.avatar_url != null ? { image: guide.avatar_url } : {}),
    ...(profileUrl != null ? { url: profileUrl } : {}),
    jobTitle: 'Fishing Guide',
    address: {
      '@type': 'PostalAddress',
      addressCountry: guide.country,
      ...(guide.city != null ? { addressLocality: guide.city } : {}),
    },
    worksFor: { '@type': 'Organization', name: 'FjordAnglers', url: SITE_URL },
  }

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Guides', item: `${SITE_URL}/guides` },
      { '@type': 'ListItem', position: 3, name: guide.full_name, ...(profileUrl != null ? { item: profileUrl } : {}) },
    ],
  }

  const faqSchema = buildFaqPageJsonLd(GUIDE_FAQ)

  const firstName = guideFirstName(guide.full_name)
  const place     = [guide.city, guide.country].filter(part => part != null && part.trim() !== '').join(', ')
  const bio       = guide.bio?.trim() ?? ''

  return (
    <div className="min-h-screen pb-[120px]" style={{ background: '#F3EDE4' }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(personSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbSchema) }} />
      {faqSchema != null && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqSchema) }} />}

      {/* ─── HERO ────────────────────────────────────────────────── */}
      <PhotoHero image={background} minHeight={540}>
        <div className="flex flex-col gap-[18px]">
          <nav aria-label="Breadcrumb" className="f-body flex flex-wrap items-center gap-2 text-[14px]" style={{ color: ON_DARK }}>
            <Link href="/guides" style={{ color: ON_DARK, textDecoration: 'none' }}>Guides</Link>
            <span aria-hidden="true">›</span>
            <span aria-current="page" style={{ color: '#FFFFFF' }}>{guide.full_name}</span>
          </nav>
          <div className="flex flex-wrap items-end gap-6">
            <Avatar guide={guide} size={112} radius={24} border="4px solid rgba(255,255,255,.85)" />
            <div className="flex flex-[1_1_420px] flex-col gap-3">
              <h1
                className="f-display"
                style={{ margin: 0, fontWeight: 700, fontSize: 'clamp(36px, 4.8vw, 60px)', lineHeight: 1.02, letterSpacing: '-.02em', color: '#FFFFFF' }}
              >
                {guide.full_name}
              </h1>
              <p className="f-body m-0 text-[17px]" style={{ color: '#F4F7F9' }}>{place}</p>
            </div>
          </div>
        </div>
      </PhotoHero>

      {/* ─── MAIN ────────────────────────────────────────────────── */}
      <main className="mx-auto flex flex-col gap-11 px-6 pt-14" style={{ maxWidth: 1200 }}>
        {bio !== '' && (
          <Section eyebrow="About" title={`${firstName}'s story`} testId="about">
            <p className="f-body m-0 max-w-[760px] whitespace-pre-line break-words text-[16.5px]" style={{ lineHeight: 1.7, color: INK }}>{bio}</p>
          </Section>
        )}

        {guide.images.length > 0 && (
          <Section eyebrow="Photos" title="Gallery" testId="photos">
            <ExperienceGallery images={guide.images} title={guide.full_name} />
          </Section>
        )}

        <section
          id="faq"
          data-section="faq"
          className={`${s.blur} ${s.guide} flex flex-wrap items-start gap-x-12 gap-y-7`}
          style={{ borderRadius: 28, padding: 'clamp(20px, 4vw, 48px)' }}
        >
          <div className="flex max-w-[360px] flex-[1_1_240px] flex-col gap-3 pt-2">
            <Eyebrow>FAQ</Eyebrow>
            <h2 className="f-display" style={{ margin: 0, fontWeight: 700, fontSize: 30, lineHeight: 1.12, letterSpacing: '-.01em', color: '#FFFFFF' }}>Before you book</h2>
          </div>
          <FaqList entries={GUIDE_FAQ} />
        </section>

        {trips.length > 0 && (
          <Section eyebrow="Trips" title={`Fish with ${firstName}`} id="trips" testId="trips">
            <ul className="m-0 grid list-none gap-x-7 gap-y-10 p-0 [grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))]">
              {trips.map(trip => (
                <li key={trip.id} className="grid min-w-0">
                  <TripCard
                    dense
                    trip={{
                      slug: '', href: trip.path, name: trip.title, region: trip.country, cover: trip.photo,
                      species: [], priceText: trip.priceText, description: trip.description,
                    }}
                  />
                </li>
              ))}
            </ul>
          </Section>
        )}
      </main>
    </div>
  )
}
