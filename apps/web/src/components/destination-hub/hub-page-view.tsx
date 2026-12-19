/**
 * The country hub (`/<hub>`, FA-1.65) drawn from its page built from sections (FA-7.14): the hub's
 * hero, then the page's sections in their order, in the 2026-11 redesign's frame
 * (docs/design/blog-hubs-2026-11).
 *
 * Hero: H1, intro and photo from the page (edited in /admin/pages; the photo is the first of the
 * page's hero gallery, else the newest offer's, else the default — tj D1 2026-12-16); the breadcrumb
 * and the facts box (season, best months, species, guides, "trips from") read live, like before. The
 * site's nav sits on the hero photo here, which is why the hub draws it rather than the (public) layout.
 *
 * Sections: the hub's own types (`hub_*`) draw their own frame; the FAQ keeps the hub's photo
 * background and the funnel's `data-section="faq"`; any other type gets the plain hub frame, or grain /
 * the orange band when the panel says so. There is no inquiry form here on purpose: the hub leads to an
 * offer page, and the offer page asks.
 *
 * `preview` (the admin route `/<hub>/preview`) marks hidden sections and measures nothing: no
 * `hub_view` / `section_view` / `hub_card_click` (HubFunnelProvider is left out), no page_view.
 */
import Link from 'next/link'
import type { ReactNode } from 'react'
import { HubFunnelProvider } from '@/components/analytics/hub-funnel'
import { SiteNav } from '@/components/layout/nav'
import { SiteFooter } from '@/components/layout/footer'
import { GhostButton, PrimaryButton, NAVY, ON_DARK, SALMON, SALMON_CTA } from '@/components/site/ui'
import { FaqList } from '@/components/site/faq'
import { PhotoHero, PHOTO_HERO_H1, PHOTO_HERO_LEAD, HUB_HERO } from '@/components/site/photo-hero'
import s from '@/components/site/grain.module.css'
import { resolveSections, type ResolvedSection } from '@/components/landing/section-registry'
import { formatCents } from '@fa/db/shared/format-price'
import { env } from '@/lib/env'
import { monthRange } from '@/lib/hubs/months'
import type { LandingPage, LandingSection } from '@fa/db/shared/landing/page'
import { faqSchema } from '@fa/db/shared/landing/section-types'
import { HubHeading } from './hub-heading'
import type { DestinationHubData } from '@fa/db/queries'

/** The hero photo when the page has none and no offer has a photo. */
const HERO_FALLBACK = '/hub/canyon.jpg'

/** A core section type the hub funnel measures (`HUB_SECTIONS`); the hub's own types mark themselves. */
const FUNNEL_SECTION: Partial<Record<string, string>> = { faq: 'faq' }

function Chevron() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#C9D6E2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}

function HubHero({ page, data, place, hasTrips }: { page: LandingPage; data: DestinationHubData; place: string; hasTrips: boolean }) {
  const { hub } = data
  const facts: { label: string; value: string; big?: boolean }[] = []
  const season = monthRange(hub.seasonMonths)
  const peak   = monthRange(hub.peakMonths)
  if (season != null) facts.push({ label: 'Season', value: season })
  if (peak != null) facts.push({ label: 'Best months', value: peak })
  if (data.species.length > 0) facts.push({ label: 'Species', value: data.species.join(', ') })
  if (data.guideCount > 0) facts.push({ label: 'Guides', value: String(data.guideCount) })
  if (data.priceFrom != null) {
    facts.push({ label: 'Trips from', value: formatCents(data.priceFrom.cents, data.priceFrom.currency), big: true })
  }
  const photo = page.heroGallery[0] ?? null

  return (
    <PhotoHero
      id="page-hero"
      image={photo?.url ?? data.ogImage ?? HERO_FALLBACK}
      minHeight={HUB_HERO.minHeight}
      shade="bottom"
      focus={photo?.focus ?? 'center'}
      top={HUB_HERO.top}
    >
      <div className="flex flex-col gap-6">
        <nav aria-label="Breadcrumb" className="f-body flex flex-wrap items-center gap-2 text-[14px]">
          <Link href="/" style={{ color: '#EEF2F5', textDecoration: 'none' }}>Home</Link>
          <Chevron />
          <Link href="/trips" style={{ color: '#EEF2F5', textDecoration: 'none' }}>All destinations</Link>
          <Chevron />
          <span aria-current="page" style={{ color: '#FFFFFF' }}>{place}</span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-8">
          <div className="flex max-w-[660px] flex-[1_1_420px] flex-col gap-5">
            <h1 className="f-display" style={PHOTO_HERO_H1}>{page.h1}</h1>
            {page.heroDescription != null && <p className="f-body m-0 text-[18px]" style={PHOTO_HERO_LEAD}>{page.heroDescription}</p>}
            {(page.cta != null || hasTrips) && (
              <div className="flex flex-wrap gap-3">
                {page.cta != null && <PrimaryButton href={page.cta.href} dark>{page.cta.label}</PrimaryButton>}
                {hasTrips && <GhostButton href="#trips">Browse trips</GhostButton>}
              </div>
            )}
          </div>
          {facts.length > 0 && (
            <dl className="m-0 flex flex-[0_1_320px] flex-col gap-[10px]" data-testid="hub-facts">
              {facts.map(fact => (
                <div key={fact.label} className={`${s.fq} flex flex-col gap-[3px]`} style={{ padding: '13px 18px' }}>
                  <dt className="f-body text-[11.5px] font-bold uppercase" style={{ letterSpacing: '.1em', color: SALMON }}>{fact.label}</dt>
                  <dd
                    className={fact.big ? 'f-display' : 'f-body'}
                    style={fact.big
                      ? { margin: 0, fontWeight: 700, fontSize: 26, color: '#FFFFFF' }
                      : { margin: 0, fontSize: '15.5px', fontWeight: 600, lineHeight: 1.35, color: '#FFFFFF' }}
                  >
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
    </PhotoHero>
  )
}

function HiddenMark() {
  return (
    <p className="f-body mb-4 w-fit rounded bg-[#0A2E4D] px-3 py-1 text-[12px] font-bold uppercase tracking-[0.1em] text-white">
      Hidden section
    </p>
  )
}

/**
 * The hub's FAQ body in the hub's own look (tj 2026-12-16): the heading column at most 360 px with a
 * heading of 38, as before the CMS. The shared `faq` renderer — and every other page's FAQ — is left
 * as it is. Same schema, so the panel's FAQ form and the JSON-LD read the same section; a section that
 * does not parse never gets here (the registry skipped it).
 */
function HubFaqBody({ raw }: { raw: LandingSection }) {
  const parsed = faqSchema.safeParse(raw)
  if (!parsed.success) return null
  const { eyebrow, heading, subtitle, items } = parsed.data
  return (
    <div className="flex flex-wrap items-start gap-x-12 gap-y-7">
      <div className="flex max-w-[360px] flex-[1_1_240px] flex-col gap-[14px] pt-2">
        <HubHeading eyebrow={eyebrow} heading={heading} dark size={38}>
          {subtitle != null && <p className="f-body m-0 mt-1 text-[16px]" style={{ lineHeight: 1.6, color: ON_DARK }}>{subtitle}</p>}
        </HubHeading>
      </div>
      <FaqList entries={items.map(q => ({ question: q.question, answer: q.answer }))} />
    </div>
  )
}

/** One section in the hub's frame (see the header). */
function HubSectionFrame({ section, raw, preview }: { section: ResolvedSection; raw: LandingSection | undefined; preview: boolean }) {
  const mark = preview && !section.visible ? <HiddenMark /> : null
  const funnel = FUNNEL_SECTION[section.type]
  const common = { id: section.anchor, 'data-section-type': section.type, ...(funnel != null && { 'data-section': funnel }) }
  let framed: ReactNode

  if (section.frame === 'none') {
    // No wrapper: a hub block with nothing to show renders nothing, and must not leave an empty
    // item (and its 80 px gap) in the column.
    framed = <>{mark}{section.node}</>
  } else if (section.type === 'faq' && section.background === 'grain') {
    // The hub's FAQ block: its own photo (Finland), not the guides' grain (tj 2026-12-16).
    framed = (
      <section {...common} className={`${s.blur} ${s.finland} scroll-mt-24 text-white`} style={{ borderRadius: 24, padding: 'clamp(20px, 4vw, 48px)' }}>
        {mark}{raw == null ? section.node : <HubFaqBody raw={raw} />}
      </section>
    )
  } else if (section.background === 'grain') {
    framed = (
      <section {...common} className={`${s.blur} ${s.guide} scroll-mt-24 text-white`} style={{ borderRadius: 24, padding: 'clamp(20px, 4vw, 48px)' }}>
        {mark}{section.node}
      </section>
    )
  } else if (section.background === 'salmon_band') {
    framed = (
      <section {...common} className="b3d scroll-mt-24 rounded-2xl text-white" style={{ background: SALMON_CTA, padding: 'clamp(20px, 3vw, 32px)' }}>
        {mark}{section.node}
      </section>
    )
  } else {
    framed = <section {...common} className="scroll-mt-24">{mark}{section.node}</section>
  }
  return section.below == null ? framed : <div className="flex flex-col gap-6">{framed}{section.below}</div>
}

export default function HubPageView({ page, data, place, preview = false }: {
  page: LandingPage
  data: DestinationHubData
  /** The hub's short name ("Norway", "Patagonia"), as its breadcrumb says it. */
  place: string
  preview?: boolean
}) {
  const ctx = { refs: page.refs, supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL, preview, cta: page.cta, pageSlug: page.hubSlug }
  const resolved = resolveSections(page.sections, page.hubSlug, ctx)
  // A hub page has no sidebar: every section is drawn at the page's width, in order.
  const sections = [...resolved.before, ...(resolved.summary == null ? [] : [resolved.summary.section]), ...resolved.column, ...resolved.after]
  const raw = new Map(page.sections.map(section => [section.id, section]))
  const hasTrips = data.offers.length > 0 && page.sections.some(section => section.type === 'hub_offers')

  const body = (
    <div className="f-body relative min-h-screen" style={{ background: '#F3EDE4', color: NAVY }}>
      <SiteNav />
      {preview && (
        <div role="status" className="f-body fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#0A2E4D] px-5 py-2.5 text-center text-[14px] font-semibold text-white shadow-lg">
          Admin preview{page.visible ? '' : ' — this page is hidden: the public gets a 404'}
        </div>
      )}
      <HubHero page={page} data={data} place={place} hasTrips={hasTrips} />
      <main className="mx-auto flex flex-col gap-20 px-6 pt-[72px]" style={{ maxWidth: 1200 }}>
        {sections.map(section => <HubSectionFrame key={section.id} section={section} raw={raw.get(section.id)} preview={preview} />)}
      </main>
      <SiteFooter />
    </div>
  )

  return preview ? body : <HubFunnelProvider slug={page.hubSlug}>{body}</HubFunnelProvider>
}
