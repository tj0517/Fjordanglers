/**
 * /experiences/[slug] — template v2 (offer-centric), sections S0–S2 (FA-1.53).
 *
 * The first screen has one job: price, group size, season and the three things
 * that make an inquiry cheap to send, before anyone scrolls. Everything it needs comes
 * from one data-layer call (`getExperienceV2`) — no component here touches Supabase
 * (CLAUDE.md rule 3), and the guide's price override is folded into the price rows
 * server-side, so it never reaches the browser.
 *
 * The frame is the site's own: `SiteNav` on top, `SiteFooter` below, and the same
 * `ExperienceGallery` v1 uses (bento + lightbox). The title sits above the gallery, the way
 * the reference pages do, so the sticky offer card starts below the photos with air around
 * it instead of touching them.
 *
 * S3–S9 are `OfferBody` (FA-1.54); S10–S14 and the three-step inquiry form are FA-1.55. The
 * whole tree sits inside `InquiryWizardProvider`, so every CTA on the page — the hero, the
 * sticky widget, the mobile bar — opens the one form, with the one set of answers.
 */

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Star } from 'lucide-react'
import { env } from '@/lib/env'
import { getExperienceV2, getHubCrumbForCountry, getRelatedExperiencePages } from '@/lib/supabase/queries'
import { getTestimonial } from '@/lib/supabase/testimonials'
import { fetchIndicativeRates } from '@/lib/fx'
import { SiteNav } from '@/components/layout/nav'
import { SiteFooter } from '@/components/layout/footer'
import { ExperienceGallery } from '@/components/trips/experience-gallery'
import { CurrencyProvider } from '@/components/experience-v2/currency-context'
import OfferChips from '@/components/experience-v2/offer-chips'
import OfferPriceLead from '@/components/experience-v2/offer-price-lead'
import OfferWidget, { type OfferWidgetProps } from '@/components/experience-v2/offer-widget'
import OfferMobileBar from '@/components/experience-v2/offer-mobile-bar'
import OfferHeroCta from '@/components/experience-v2/offer-hero-cta'
import OfferBody from '@/components/experience-v2/offer-body'
import OfferStory from '@/components/experience-v2/offer-story'
import OfferReviews from '@/components/experience-v2/offer-reviews'
import TestimonialBanner from '@/components/testimonial-banner'
import OfferLogistics from '@/components/experience-v2/offer-logistics'
import OfferFaq from '@/components/experience-v2/offer-faq'
import OfferInquiry from '@/components/experience-v2/offer-inquiry'
import OfferMoreTrips from '@/components/experience-v2/offer-more-trips'
import { InquiryWizardProvider, type InquiryWizardPage } from '@/components/inquiry-wizard/inquiry-wizard'
import { mergeSpecies } from '@/lib/landing/form-species'
import { ExperienceFunnelProvider } from '@/components/analytics/experience-funnel'
import { serializeJsonLd } from '@/lib/seo/offer-jsonld'
import { v2Description, v2FromPrice, v2OfferJsonLd } from '@/lib/seo/v2-offer-jsonld'
// The inquiry section of S14. The CTAs keep the href even though they also open the wizard.
import { INQUIRY_ANCHOR } from '@/components/experience-v2/inquiry-anchor'
import { SITE_URL } from '@/lib/site'
import { CREAM, INK, LINE, MUTED, SAND } from '@/components/site/ui'


/**
 * The sections whose view is counted in the GA4 funnel (FA-1.60), by the wireframe's own
 * `data-section` names: S9 price and deposit, S13 FAQ, S5 who it's for — and who it isn't.
 */
const FUNNEL_SECTIONS_V2 = {
  pricing: '[data-section="S9"]',
  faq:     '[data-section="S13"]',
  // Stopped 2026-10-20 (FA-1.62, tj): S5 is no longer rendered, so `section_view:fit` reads 0
  // from then on — not a drop in interest. Kept so the step comes back with S5.
  fit:     '[data-section="S5"]',
}

/**
 * Metadata for a v2 page: the page's own `meta_title` / `meta_description`, falling back
 * to its name. `absolute` when the stored title already carries the site suffix, so it is
 * not appended twice by the root layout's `title.template` (FA-0.12 — same guard as v1).
 */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const page = await getExperienceV2(slug)
  if (page == null) return {}

  const title = page.metaTitle ?? page.experienceName

  return {
    title: title.endsWith('| FjordAnglers') ? { absolute: title } : title,
    description: v2Description(page),
    alternates: { canonical: `${SITE_URL}/experiences/${slug}` },
    openGraph: {
      title,
      description: page.metaDescription ?? undefined,
      url: `${SITE_URL}/experiences/${slug}`,
      // 'website' is the only Next.js Open Graph type that fits an offer page (there is no 'product').
      type: 'website' as const,
      images: page.heroImageUrl != null ? [{ url: page.heroImageUrl }] : undefined,
    },
  }
}

export default async function ExperienceV2({ slug }: { slug: string }) {
  const page = await getExperienceV2(slug)
  if (page == null) notFound()

  // Display only, never stored, never charged (CLAUDE.md rule 6). A provider that fails
  // returns nothing usable and the "≈" line simply does not appear.
  // A testimonial only stands in for an empty S10 (FA-1.69) — the page's own reviews always win.
  const [rates, related, testimonial] = await Promise.all([
    fetchIndicativeRates(page.currency),
    getRelatedExperiencePages({ pageId: page.id, country: page.country, region: page.region }),
    page.reviews.length === 0 ? getTestimonial([page.country]) : null,
  ])

  const primary = page.guides.find(g => g.isPrimary) ?? page.guides[0] ?? null

  const whatsappUrl = `https://wa.me/${env.NEXT_PUBLIC_WHATSAPP_NUMBER}?text=${encodeURIComponent(
    `Hi, I am looking at ${page.experienceName}. Dates: ___ Anglers: ___`,
  )}`

  const images = [page.heroImageUrl, ...page.galleryImageUrls]
    .filter((url): url is string => url != null && url !== '')
    .map((url, i) => ({ id: String(i), url, is_cover: i === 0 }))

  // What the form needs to know about the page it is on. `fromTotalCents` is the same number
  // the widget prints as "from …" (FA fee included), so the budget checkbox confirms the price
  // the angler actually saw, not a different one.
  const wizardPage: InquiryWizardPage = {
    experiencePageId: page.id,
    experienceName:   page.experienceName,
    country:          page.country,
    responseSlaHours: page.responseSlaHours,
    licenseUrl:       page.license?.links.find(link => link.url != null)?.url ?? null,
    offerMode:        page.offerMode,
    currency:         page.currency,
    fromTotalCents:   v2FromPrice(page)?.totalCents ?? null,
    priceFromCents:     page.priceFromCents,
    priceToCents:       page.priceToCents,
    minDays:            page.minDays,
    maxDays:            page.maxDays,
    maxAnglersPerGuide: page.maxAnglersPerGuide,
    whatsappUrl,
    // Design pass 2, batch 10: "What would you like to catch?" offers the offer's species, in order.
    species:            mergeSpecies([page.speciesDetails.map(s => s.name.trim()).filter(n => n !== '')]),
  }

  const widget: OfferWidgetProps = {
    offerMode:          page.offerMode,
    prices:             page.prices,
    feePct:             page.feePct,
    currency:           page.currency,
    maxAnglersPerGuide: page.maxAnglersPerGuide,
    minDays:            page.minDays,
    maxDays:            page.maxDays,
    priceFromCents:     page.priceFromCents,
    priceToCents:       page.priceToCents,
    responseSlaHours:   page.responseSlaHours,
    inquiryHref:        INQUIRY_ANCHOR,
    whatsappUrl,
    guide: primary != null
      ? {
          fullName:          primary.fullName,
          avatarUrl:         primary.avatarUrl,
          googleRating:      primary.googleRating,
          googleReviewCount: primary.googleReviewCount,
        }
      : null,
  }

  // `slug` is the one this page was rendered under — the public route has already redirected
  // a retired alias, so it is the canonical one; the preview renders the same component, so
  // ?preview=v2 reports page_version 2 as well.
  // Structured data: the same trip / breadcrumb / FAQ blocks v1 emits, built by the shared builder (FA-1.81).
  const jsonLd = v2OfferJsonLd(page, slug, await getHubCrumbForCountry(page.country))

  return (
   <ExperienceFunnelProvider version={2} slug={slug} sections={FUNNEL_SECTIONS_V2}>
    <CurrencyProvider baseCurrency={page.currency} rates={rates}>
     <InquiryWizardProvider page={wizardPage}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd.trip) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd.breadcrumb) }} />
      {jsonLd.faq != null && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd.faq) }} />
      )}
      <SiteNav />

      {/* The site's warm sand — the same ground v1 and the home page stand on. */}
      <main style={{ background: '#F3EDE4', color: 'var(--fa-navy)' }} className="pb-24 md:pb-16">
        {/* Mobile: the photos run full-bleed under the fixed nav, as on v1. */}
        {images.length > 0 && (
          <div className="relative pt-[72px] md:hidden">
            <ExperienceGallery images={images} title={page.experienceName} topMobile visibleAt="mobile" mobileHeight="clamp(240px, 56vw, 380px)" />
            <Link
              href="/trips"
              className="absolute left-4 top-[84px] z-10 inline-flex items-center gap-1.5 rounded-full py-1.5 pl-2.5 pr-3 text-[13px] font-semibold text-white"
              style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(6px)' }}
            >
              <ArrowLeft aria-hidden size={14} strokeWidth={2.25} />
              Trips
            </Link>
          </div>
        )}

        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 md:pt-[72px]">
          {/* ── S1 title block — above the gallery on desktop ── */}
          <div className="mt-6 md:mt-10">
            <nav aria-label="Breadcrumb" className="mb-6 hidden flex-wrap items-center gap-3 text-[14px] md:flex" style={{ color: MUTED }}>
              <Link
                href="/trips"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[9px] px-3.5 font-semibold"
                style={{ color: 'var(--fa-navy)', background: CREAM, border: `1.5px solid ${LINE}` }}
              >
                <ArrowLeft aria-hidden size={14} strokeWidth={2.25} />
                All trips
              </Link>
              <span>{page.country} › {page.region}</span>
            </nav>

            <div className="anim-1 relative">
              <h1 className="f-display max-w-[20ch] font-bold leading-[1.05] tracking-[-0.015em]" style={{ fontSize: 'clamp(32px, 4.4vw, 52px)' }}>
                {page.experienceName}
              </h1>

              {page.introText != null && (
                <p className="mt-3.5 max-w-[62ch] text-[17px] leading-[1.6] md:text-[18px]" style={{ color: INK }}>
                  {page.introText}
                </p>
              )}

              {primary?.googleRating != null && (
                <p className="mt-4 flex items-center gap-1.5 text-sm" data-testid="offer-rating">
                  <Star aria-hidden size={15} fill="currentColor" strokeWidth={0} />
                  <b>{primary.googleRating.toFixed(1)}</b>
                  {primary.googleReviewCount != null && <span style={{ color: 'rgba(10,46,77,0.7)' }}>· {primary.googleReviewCount} reviews</span>}
                  {primary.googleProfileUrl != null && (
                    <>
                      <span style={{ color: 'rgba(10,46,77,0.7)' }}>·</span>
                      <a
                        href={primary.googleProfileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline decoration-[rgba(10,46,77,0.3)] underline-offset-4 hover:decoration-current"
                      >
                        see them on Google
                      </a>
                    </>
                  )}
                </p>
              )}
            </div>
          </div>

          {/* ── S1 gallery — desktop bento with lightbox; its own bottom margin is the
                 air between the photos and the offer card. ── */}
          {images.length > 0 && (
            <div className="mt-8 hidden md:block">
              <ExperienceGallery images={images} title={page.experienceName} visibleAt="desktop" />
            </div>
          )}

          {/* ── two columns: the page on the left, the widget sticky on the right.
                 The flex container ends right before #recenzje, which is exactly how far
                 the sticky card is meant to travel. ── */}
          <div className="flex items-start gap-12">
            <div className="min-w-0 flex-1">
              {/* Mobile: the price sits above the chips. There is no calculator in the page
                  body on a phone (FA-1.99, D1) — the CTA below and the bottom bar open the form
                  at step 1. Desktop shows the calculator in the sticky card instead. */}
              <div className="mt-5 md:hidden">
                <OfferPriceLead
                  offerMode={page.offerMode}
                  prices={page.prices}
                  feePct={page.feePct}
                  currency={page.currency}
                  maxAnglersPerGuide={page.maxAnglersPerGuide}
                  priceFromCents={page.priceFromCents}
                  priceToCents={page.priceToCents}
                />
              </div>

              <div className="anim-2 mt-5 md:mt-0">
                <OfferChips
                  region={page.region}
                  minDays={page.minDays}
                  maxDays={page.maxDays}
                  maxAnglersPerGuide={page.maxAnglersPerGuide}
                  seasonMonths={page.seasonMonths}
                  includes={page.includes}
                  heroFacts={page.heroFacts}
                />
              </div>

              {/* Mobile: the CTA is above the fold on its own, so the first screen ends on
                  an action rather than on a form the visitor has to scroll to find. The
                  bottom bar repeats it once the hero is scrolled past. */}
              <OfferHeroCta href={INQUIRY_ANCHOR}>
                {page.offerMode === 'custom' ? 'Plan your trip' : 'Check availability'}
              </OfferHeroCta>

              {/* The three lines that make sending an inquiry cost nothing — the mockup's sand strip. */}
              <ul
                className="anim-3 mt-3 grid list-none gap-0.5 rounded-2xl p-1.5 md:mt-[18px] [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]"
                style={{ background: SAND }}
                data-testid="offer-assurances"
              >
                {[
                  'Inquiry is free and non-binding',
                  'Deposit only after you accept the offer',
                  `We answer within ${page.responseSlaHours} h`,
                ].map(text => (
                  <li key={text} className="flex items-center gap-2.5 px-3 py-2.5 text-[14.5px] font-medium">
                    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="flex-none">
                      <path d="m5 12.5 4.5 4.5L19 7.5" />
                    </svg>
                    <span className="leading-snug">{text}</span>
                  </li>
                ))}
              </ul>

              {/* ── S3–S9 (FA-1.54) with the written story slotted in after "At a glance".
                     S8 carries #jak-dziala and S9 #cena, the anchors the CTA points at. ── */}
              <OfferBody
                page={page}
                story={
                  <OfferStory
                    storyText={page.storyText}
                    contentBlocks={page.contentBlocks}
                    speciesDetails={page.speciesDetails}
                    catchesText={page.catchesText}
                    environment={page.environment}
                  />
                }
              />
            </div>

            {/* Follows the auto-hiding nav: under it while shown, near the top once it is gone. */}
            <aside
              className="anim-2 hidden w-[360px] flex-none md:block"
              style={{ position: 'sticky', top: 'var(--nav-offset, 92px)', transition: 'top 0.3s ease' }}
            >
              <OfferWidget {...widget} />
            </aside>
          </div>

          {/* ── S10–S14 (FA-1.55) — S12 "What to bring" sits in OfferBody since FA-1.62.
                 #recenzje also ends the sticky column above. No reviews: one testimonial
                 in S10's place (FA-1.69). ── */}
          <OfferReviews
            reviews={page.reviews}
            googleRating={primary?.googleRating ?? null}
            googleReviewCount={primary?.googleReviewCount ?? null}
            googleProfileUrl={primary?.googleProfileUrl ?? null}
          />
          <TestimonialBanner testimonial={testimonial} />
          <OfferLogistics
            locationLat={page.locationLat}
            locationLng={page.locationLng}
            nearestAirport={page.nearestAirport}
            suggestedLodging={page.suggestedLodging}
            seasonMonths={page.seasonMonths}
            peakMonths={page.peakMonths}
            seasonPeriods={page.seasonPeriods}
            region={page.region}
          />
          <OfferFaq faq={page.faq} />
          <OfferInquiry />
          <OfferMoreTrips related={related} country={page.country} region={page.region} />
        </div>
      </main>

      <OfferMobileBar>
        <OfferWidget {...widget} compact />
      </OfferMobileBar>

      <SiteFooter />
     </InquiryWizardProvider>
    </CurrencyProvider>
   </ExperienceFunnelProvider>
  )
}
