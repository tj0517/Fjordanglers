/**
 * A page built from sections (FA-7.01): the hero from the page row, then each section through the
 * registry. Layout only — every word, photo and link comes from the data. An empty field is never
 * drawn: no element instead of a placeholder (PAGES.md).
 *
 * FA-7.04 — the v2 offer template for pages like /iceland/day-trips (PAGES.md "Szablon islandzki"):
 *   - Hero v2: the back button ("← <hub>", a small cream button; where it leads is the page's
 *     `back_href` in /admin/pages — none = no button, design pass 4), the crumbs (the H1 is the last one, D7), H1, description, the 1+4 gallery
 *     with "Show all photos";
 *   - an `offer_summary` section opens a column with the price box beside it, which runs next to the
 *     `flow` sections after it; the rest spans the page;
 *   - on a phone the price box stands at the top of the page (FA-7.25), the v2 bottom bar follows
 *     further down, and every grid is one column;
 *   - one offer choice for the whole page, so a trip card can pick the offer the form files against.
 *
 * `preview` (admin preview route only) adds a banner and marks hidden sections; the public route
 * never receives hidden ones. It also turns measuring off (analytics/landing-measure): no
 * web_events and no Ads conversion from the preview's forms.
 */
import Link from 'next/link'
import { SiteNav } from '@/components/layout/nav'
import { SiteFooter } from '@/components/layout/footer'
import OfferMobileBar from '@/components/experience-v2/offer-mobile-bar'
import s from '@/components/site/grain.module.css'
import { ArrowLeft } from 'lucide-react'
import { GhostButton, INK, LINE, PrimaryButton, SALMON_CTA, buttonClass } from '@/components/site/ui'
import { HUB_HERO, PHOTO_HERO_H1, PHOTO_HERO_LEAD, PhotoHero } from '@/components/site/photo-hero'
import { getHubCountries, getHubForSlug } from '@fa/db/shared/destinations'
import { landingPagePath, type LandingPage } from '@fa/db/shared/landing/page'
import { env } from '@/lib/env'
import { HeroGallery } from './hero-gallery'
import { OfferChoiceProvider } from './sections/offer-choice'
import { PlanPickProvider } from './sections/plan-pick'
import { pageFromPrice, pageInquiryForm, resolveSections, type ResolvedSection } from './section-registry'
import { StickyCtaBar } from './sticky-cta-bar'
import { LandingMeasureProvider } from '@/components/analytics/landing-measure'
import { ExperienceFunnelProvider } from '@/components/analytics/experience-funnel'
import { offerPageInquiryForm, type OfferPageWizard } from './sections/offer-page-form'

/**
 * FA-7.13: the page is an offer's CMS page at /experiences/<slug>, or (FA-A.31) a page under a hub
 * linked to an offer, whose `slug` is `<hub>/<page>`. Its form files against the offer
 * with the offer's rules (`offerPageInquiryForm`), the experience funnel measures it as
 * `page_version` 3 under the plain offer slug (nothing at all in the preview), and the preview banner
 * says the old page is what the public sees while this one is hidden. Absent: everything as before.
 */
export type OfferPageInput = { slug: string; wizard: OfferPageWizard }

/** The sections the funnel counts on an offer's CMS page (GA4 `section_view`), by type. */
const OFFER_PAGE_FUNNEL_SECTIONS = {
  pricing: '[data-section-type="offer_prices"]',
  faq:     '[data-section-type="faq"]',
}

/** The hub's name in the crumbs: its one country ("Iceland"), else its region group ("Patagonia"). */
function hubLabel(hubSlug: string): string {
  const hub = getHubForSlug(hubSlug)
  if (hub == null) return hubSlug
  const countries = getHubCountries(hub)
  return countries.length === 1 && countries[0] != null ? countries[0] : hub.group
}

function HiddenMark() {
  return (
    <p className="f-body mb-4 w-fit rounded bg-[#0A2E4D] px-3 py-1 text-[12px] font-bold uppercase tracking-[0.1em] text-white">
      Hidden section
    </p>
  )
}

/** One section in its frame: cream with a separator line, grain block, or the orange band (STYLE §4). */
function SectionFrame({ section, preview, first }: { section: ResolvedSection; preview: boolean; first: boolean }) {
  const mark = preview && !section.visible ? <HiddenMark /> : null
  const common = { id: section.anchor, 'data-section-type': section.type }

  if (section.frame === 'none') {
    return <div {...common} className="scroll-mt-24">{mark}{section.node}</div>
  }
  if (section.background === 'grain') {
    return (
      <section {...common} className={`${s.blur} ${s.guide} scroll-mt-24 rounded-3xl text-white`} style={{ padding: 'clamp(20px, 4vw, 48px)' }}>
        {mark}{section.node}
      </section>
    )
  }
  if (section.background === 'salmon_band') {
    return (
      <section {...common} className="b3d scroll-mt-24 rounded-2xl text-white" style={{ background: SALMON_CTA, padding: 'clamp(20px, 3vw, 32px)' }}>
        {mark}{section.node}
      </section>
    )
  }
  const line = !first && !section.continues
  return (
    <section
      {...common}
      className={`scroll-mt-24 ${line ? 'border-t pt-11' : ''}`}
      style={line ? { borderColor: LINE } : undefined}
    >
      {mark}{section.node}
    </section>
  )
}

/**
 * The full-bleed hero (`hero_style = 'full_bleed'`): the country hub's hero — the same frame
 * (site/photo-hero), height, gradient and type — with the page's first hero photo at its crop point,
 * the H1, the hero description and the page's buttons. No breadcrumb and no back button: an overview
 * page is where "← <hub>" leads. A page with a sidebar keeps its buttons in the sidebar.
 */
function FullBleedHero({ page, buttons }: { page: LandingPage; buttons: boolean }) {
  const photo = page.heroGallery[0] ?? null
  const cta2 = page.cta2 ?? null
  return (
    <PhotoHero id="page-hero" image={photo?.url ?? null} focus={photo?.focus} minHeight={HUB_HERO.minHeight} shade="bottom" top={HUB_HERO.top}>
      <div className="flex max-w-[660px] flex-col gap-5" data-testid="hero-full-bleed">
        <h1 className="f-display" style={PHOTO_HERO_H1}>{page.h1}</h1>
        {page.heroDescription != null && <p className="f-body m-0 text-[18px]" style={PHOTO_HERO_LEAD}>{page.heroDescription}</p>}
        {buttons && (page.cta != null || cta2 != null) && (
          <div className="flex flex-wrap gap-3" data-testid="hero-buttons">
            {page.cta != null && <PrimaryButton href={page.cta.href} dark>{page.cta.label}</PrimaryButton>}
            {cta2 != null && <GhostButton href={cta2.href} external={!cta2.href.startsWith('/')}>{cta2.label}</GhostButton>}
          </div>
        )}
      </div>
    </PhotoHero>
  )
}

function SectionList({ sections, preview, gap, firstHasLine = false }: {
  sections: ResolvedSection[]
  preview: boolean
  gap: string
  firstHasLine?: boolean
}) {
  return (
    <div className={`flex flex-col ${gap}`}>
      {sections.map((section, i) => {
        const frame = <SectionFrame key={section.id} section={section} preview={preview} first={i === 0 && !firstHasLine} />
        return section.below == null ? frame : (
          <div key={section.id} className="flex flex-col gap-6" data-section-with-below={section.type}>
            {frame}
            {section.below}
          </div>
        )
      })}
    </div>
  )
}

export default function LandingPageView({ page, preview = false, previewLink, offerPage }: { page: LandingPage; preview?: boolean; previewLink?: string; offerPage?: OfferPageInput }) {
  // The page's address without its leading slash — `iceland/day-trips` for a page at /<hub>/<slug>
  // (FA-7.11: built by `landingPagePath`, by kind). The forms send it as `page_slug`; the water cards
  // link under it.
  const pageSlug = (landingPagePath(page) ?? `/${page.hubSlug}`).slice(1)
  const ctx = {
    refs: page.refs,
    supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
    preview,
    previewLink,
    cta: page.cta,
    pageSlug,
  }
  const { before, summary, column, after } = resolveSections(page.sections, pageSlug, ctx)
  const inquiryForm = offerPage != null
    ? offerPageInquiryForm(page.sections, page.refs, offerPage.wizard)
    : pageInquiryForm(page.sections, page.refs, pageSlug, page.h1)
  const hub = hubLabel(page.hubSlug)
  // A page without a sidebar gets the pinned CTA bar (design pass 9) for its main button.
  const ctaBar = summary == null && page.cta != null
  // Design pass 2, batch 7: an overview page (/iceland/trips) can take the country hub's hero.
  const fullBleed = page.heroStyle === 'full_bleed'

  const hiddenNote = page.kind === 'experience' ? ' — this page is not live: the public sees the old page' : ' — this page is hidden: the public gets a 404'

  const view = (
    <LandingMeasureProvider measure={!preview}>
      <SiteNav />
      {preview && (
        // Fixed at the bottom: at the top it would sit under the fixed SiteNav. On a phone with the
        // offer bar it sits above that bar, so the admin sees the bar as anglers do.
        <div role="status" className={`f-body fixed ${ctaBar ? 'bottom-24' : summary?.mobile != null ? 'bottom-24 md:bottom-4' : 'bottom-4'} left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#0A2E4D] px-5 py-2.5 text-center text-[14px] font-semibold text-white shadow-lg`}>
          Admin preview{page.visible ? '' : hiddenNote}
        </div>
      )}
      {/* The client components (the offer choice, the bottom bar) stay inside <main>: as siblings
          of SiteNav they shifted its useId on hydration (measured: a mismatch on every load). */}
      <main className="bg-[#F3EDE4] pb-24 text-[#0A2E4D]">
        <OfferChoiceProvider form={inquiryForm}>
          {/* FA-7.08: "A plan like this" names its plan in the "Plan your trip" form. */}
          <PlanPickProvider>
          {fullBleed && <FullBleedHero page={page} buttons={summary == null} />}
          {/* Under the full-bleed hero the hub's 72 px; under the nav the gallery hero's 112 px. */}
          <div className={`mx-auto flex w-full flex-col gap-14 px-5 sm:px-6 ${fullBleed ? 'pt-[72px]' : 'pt-28'}`} style={{ maxWidth: 1200 }}>
            {!fullBleed && (
            <div className="flex flex-col gap-6">
              <nav aria-label="Breadcrumb" className="f-body flex flex-wrap items-center gap-x-4 gap-y-1 text-[14.5px]">
                {page.backHref != null && (
                  <Link
                    href={page.backHref}
                    data-testid="hero-back"
                    className={`${buttonClass.cream} inline-flex min-h-[36px] items-center gap-1.5 rounded-[10px] px-3.5 text-[14px] font-bold`}
                    style={{ textDecoration: 'none' }}
                  >
                    <ArrowLeft aria-hidden size={15} strokeWidth={2.4} />
                    {hub}
                  </Link>
                )}
                <span style={{ color: INK }}>{hub} › {page.h1}</span>
              </nav>
              <header id="page-hero" className="flex flex-col gap-6">
                <div className="flex flex-col gap-4">
                  <h1 className="f-display text-[38px] font-bold leading-[1.08] tracking-[-0.01em] md:text-[50px]">{page.h1}</h1>
                  {page.heroDescription != null && (
                    <p className="f-body m-0 max-w-[760px] text-[17.5px]" style={{ lineHeight: 1.55, color: INK }}>{page.heroDescription}</p>
                  )}
                </div>
                {/* The hero's buttons, over the gallery as in the mockups (a page with a summary has its
                    CTA in the sidebar instead). The second one (FA-7.08) only when its link is set. */}
                {summary == null && (page.cta != null || page.cta2 != null) && (
                  <div className="flex flex-wrap items-center gap-3" data-testid="hero-buttons">
                    {page.cta != null && (
                      <a href={page.cta.href} className={`${buttonClass.primary} inline-flex min-h-[48px] items-center rounded-xl px-6 text-[16px] font-bold text-white`} style={{ background: SALMON_CTA }}>
                        {page.cta.label}
                      </a>
                    )}
                    {page.cta2 != null && (
                      <a href={page.cta2.href} data-testid="hero-cta2" className={`${buttonClass.cream} inline-flex min-h-[48px] items-center rounded-xl px-6 text-[16px] font-bold`}>
                        {page.cta2.label}
                      </a>
                    )}
                  </div>
                )}
                {page.heroGallery.length > 0 && <HeroGallery photos={page.heroGallery} title={page.h1} />}
              </header>
            </div>
            )}

            {before.length > 0 && <SectionList sections={before} preview={preview} gap="gap-14" />}

            {summary != null && (
              // The v2 offer page's breakpoint: from md the price box is the sidebar, below it stands first,
              // under the hero. One box in the page, placed by the grid — never drawn twice.
              <div className="grid grid-cols-1 gap-10 md:grid-cols-[minmax(0,1fr)_300px] md:gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-12">
                <aside className="md:order-last" data-section-type={summary.section.type}>
                  {/* Follows the auto-hiding nav, as on the v2 offer page. */}
                  <div className="md:sticky" style={{ top: 'var(--nav-offset, 92px)', transition: 'top 0.3s ease' }}>
                    {preview && !summary.section.visible && <HiddenMark />}
                    {summary.aside}
                  </div>
                </aside>
                <div className="flex min-w-0 flex-col gap-11">
                  {column.length > 0 && <SectionList sections={column} preview={preview} gap="gap-11" />}
                </div>
              </div>
            )}

            {after.length > 0 && <SectionList sections={after} preview={preview} gap="gap-14" />}
          </div>
          </PlanPickProvider>
          {/* Fixed to the bottom of the screen: where it sits in the DOM does not show. Inside the
              offer choice, so its button opens the page's form as the sidebar's does. */}
          {summary?.mobile != null && <OfferMobileBar>{summary.mobile}</OfferMobileBar>}
          {ctaBar && page.cta != null && (
            <StickyCtaBar title={page.h1} price={pageFromPrice(page.sections, page.refs)} primary={page.cta} secondary={page.cta2 ?? null} heroId="page-hero" />
          )}
        </OfferChoiceProvider>
      </main>
      <SiteFooter />
    </LandingMeasureProvider>
  )

  if (offerPage == null) return view
  return (
    <ExperienceFunnelProvider version={3} slug={offerPage.slug} sections={OFFER_PAGE_FUNNEL_SECTIONS} measure={!preview}>
      {view}
    </ExperienceFunnelProvider>
  )
}
