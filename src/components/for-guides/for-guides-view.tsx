/**
 * /for-guides — the page for guides who want to work with FjordAnglers, built from
 * docs/design/for-guides-2026-11/PartnerGuides.dc.html (copy 1:1 from the mockup) with the pieces
 * the hubs and the guides list already use: the photo hero, section headings, grain blocks, the FAQ
 * list and the buttons. Order: hero → why → how it works (#how) → FAQ → join (#join).
 *
 * The page renders the nav itself (like the hubs), because its CTA is "Become a partner" → #join.
 * The trust line under the hero buttons shows the live inquiry count (`getRecentInquiryCount`); with
 * no count it is not shown at all.
 */

import type { ReactNode } from 'react'
import { SiteNav } from '@/components/layout/nav'
import { SiteFooter } from '@/components/layout/footer'
import { FaqList, type FaqEntry } from '@/components/site/faq'
import { PhotoHero } from '@/components/site/photo-hero'
import {
  CREAM, Eyebrow, GhostButton, MUTED, NAVY, NavyButton, ON_DARK, ON_DARK_SOFT, PrimaryButton, SALMON,
  SALMON_ON_DARK, SectionHeading,
} from '@/components/site/ui'
import { JOIN_ANCHOR, PARTNER_LINKS, partnerHref } from '@/lib/partner-links'
import s from '@/components/site/grain.module.css'

const HERO_IMAGE = '/hub/iceland.jpg'

type Reason = { title: string; mark: ReactNode; bg: string; points: readonly string[] }

const REASONS: readonly Reason[] = [
  {
    title: 'It costs you nothing',
    mark: <span className="f-display" style={{ fontWeight: 700, fontSize: 64, lineHeight: 1, color: SALMON_ON_DARK }}>0</span>,
    bg: s.nz,
    points: [
      'No sign-up fee, no monthly fee.',
      'Only when a client books: 10% of the guiding part. Accommodation and licences stay 100% yours.',
      'The client pays you the rest directly. We never hold your money.',
    ],
  },
  {
    title: 'We take the work off you',
    mark: (
      <svg aria-hidden="true" width="56" height="56" viewBox="0 0 24 24" fill="none" stroke={SALMON_ON_DARK} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" />
      </svg>
    ),
    bg: s.iceland,
    points: [
      'We answer every inquiry, ask the questions and write the offer in your name.',
      'You get one request with the full brief and answer with one tap.',
      'We collect the deposit and check in with the client before the trip.',
    ],
  },
  {
    title: 'We bring you clients',
    mark: (
      <svg aria-hidden="true" width="56" height="56" viewBox="0 0 24 24" fill="none" stroke={SALMON_ON_DARK} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7" /><path d="M18.5 14a6.5 6.5 0 0 1 3 6" />
      </svg>
    ),
    bg: s.fjord,
    points: [
      'We find anglers through ads, our blog and Instagram, at our cost.',
      'They reach you knowing the dates, the price and what the day looks like.',
      'Your profile and name in our content, so clients ask for you.',
    ],
  },
]

/** Step 2 is the highlighted one (salmon, white text); the rest are cream. */
const STEPS = [
  { title: 'A client asks us',  body: 'We reply within 24 hours, collect the brief and quote your price.' },
  { title: 'You tap yes',       body: 'One request in the app and a message: accept, decline or suggest another date.', highlight: true },
  { title: 'The client books',  body: 'The deposit is paid to us only after your yes. Then we introduce you.' },
  { title: 'You guide',         body: 'The client pays you the rest directly. We ask them for a review afterwards.' },
] as const

const FOR_GUIDES_FAQ: readonly FaqEntry[] = [
  { question: 'Do you take 10% of my whole price?', answer: 'No. Only of the guiding part: guiding, boat and gear. Accommodation and licences are yours in full.' },
  { question: 'I work on net rates. Does that work?', answer: 'Yes. Give us your net rate and we add our fee on top for the client.' },
  { question: 'Do I have to work only with you?', answer: 'No. Keep your own clients and other partners.' },
  { question: "What if I am busy and can't answer?", answer: "Decline with one tap, or don't answer and we follow up. We never confirm a client without your yes." },
]

const JOIN_STEPS: readonly { lead: string; rest: string }[] = [
  { lead: 'A 20-minute call with Tymon:', rest: ' your waters, season and prices.' },
  { lead: 'Accept the agreement', rest: ' with one message.' },
  { lead: 'Connect your calendar', rest: ' and send us a few photos.' },
]

function Hero({ inquiryCount }: { inquiryCount: number | null }) {
  return (
    <PhotoHero image={HERO_IMAGE} minHeight={640}>
      <div className="flex max-w-[700px] flex-col gap-5">
        <Eyebrow dark>For guides</Eyebrow>
        <h1
          className="f-display"
          style={{ margin: 0, fontWeight: 700, fontSize: 'clamp(42px, 5.6vw, 72px)', lineHeight: 1, letterSpacing: '-.02em', color: '#FFFFFF' }}
        >
          You guide. <span style={{ fontStyle: 'italic', color: SALMON_ON_DARK }}>We bring the anglers.</span>
        </h1>
        <p className="f-body m-0 text-[18px]" style={{ lineHeight: 1.55, color: '#F4F7F9' }}>
          Free to join. We find the clients, answer them, sell the trip and hand you a confirmed booking. You set your prices and fish.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <PrimaryButton href={JOIN_ANCHOR} dark>Book a 20-minute call</PrimaryButton>
          <GhostButton href="#how">How it works</GhostButton>
        </div>
        {inquiryCount != null && inquiryCount > 0 && (
          <p className="f-body m-0 inline-flex flex-wrap items-center gap-2 text-[15px]" style={{ lineHeight: 1.4, color: ON_DARK_SOFT }} data-testid="for-guides-inquiries">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={SALMON_ON_DARK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
            </svg>
            <span>
              <strong style={{ color: '#FFFFFF' }}>{inquiryCount} angler {inquiryCount === 1 ? 'inquiry' : 'inquiries'}</strong> in the last 12 weeks
            </span>
          </p>
        )}
      </div>
    </PhotoHero>
  )
}

function Why() {
  return (
    <section data-block="why" className="flex flex-col gap-8">
      <div className="max-w-[720px]"><SectionHeading eyebrow="Why guides work with us" title="Three reasons. That's the whole offer." size={44} /></div>
      <div className="grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))' }}>
        {REASONS.map(reason => (
          <article
            key={reason.title}
            className={`${s.blur} ${reason.bg} flex flex-col gap-4`}
            style={{ minHeight: 460, padding: 'clamp(24px, 3vw, 32px)', borderRadius: 24 }}
          >
            {reason.mark}
            <h3 className="f-display m-0" style={{ fontWeight: 700, fontSize: 28, lineHeight: 1.12, color: '#FFFFFF' }}>{reason.title}</h3>
            <ul className="m-0 mt-auto flex list-none flex-col gap-3 p-0">
              {reason.points.map(point => (
                <li key={point} className="f-body flex gap-3 text-[16px]" style={{ lineHeight: 1.5, color: ON_DARK }}>
                  <span aria-hidden="true" className="mt-2 h-2 w-2 flex-none rounded-full" style={{ background: SALMON }} />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  )
}

function HowItWorks() {
  return (
    <section id="how" data-block="how-it-works" className="flex scroll-mt-28 flex-col gap-8">
      <div className="max-w-[720px]"><SectionHeading eyebrow="How it works" title="Your part is one tap and the trip." size={44} /></div>
      <ol className="m-0 grid list-none gap-5 p-0" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(250px, 100%), 1fr))' }}>
        {STEPS.map((step, i) => {
          const highlight = 'highlight' in step && step.highlight
          return (
            <li
              key={step.title}
              data-step={i + 1}
              data-highlight={highlight || undefined}
              className="flex flex-col gap-[10px]"
              style={{ minHeight: 230, padding: 28, borderRadius: 20, background: highlight ? SALMON : CREAM, border: `1.5px solid ${NAVY}` }}
            >
              <span aria-hidden="true" className="f-display" style={{ fontWeight: 600, fontSize: 52, lineHeight: 1, color: highlight ? '#FFFFFF' : SALMON, marginBottom: 'auto' }}>
                {i + 1}
              </span>
              <h3 className="f-display m-0" style={{ fontWeight: 600, fontSize: 22, lineHeight: 1.2, color: highlight ? '#FFFFFF' : NAVY }}>{step.title}</h3>
              <p className="f-body m-0 text-[15px]" style={{ lineHeight: 1.55, color: highlight ? '#FFFFFF' : MUTED }}>{step.body}</p>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function Faq() {
  return (
    <section
      id="faq"
      data-block="faq"
      className={`${s.blur} ${s.finland} flex scroll-mt-28 flex-wrap items-start gap-x-12 gap-y-7`}
      style={{ borderRadius: 24, padding: 'clamp(20px, 4vw, 48px)' }}
    >
      <div className="flex max-w-[360px] flex-[1_1_240px] flex-col gap-[14px] pt-2">
        <SectionHeading eyebrow="FAQ" title="Questions guides ask" dark size={38}>
          <p className="f-body m-0 mt-1 text-[16px]" style={{ lineHeight: 1.6, color: ON_DARK }}>Everything else we cover on the call.</p>
        </SectionHeading>
      </div>
      <FaqList entries={FOR_GUIDES_FAQ} />
    </section>
  )
}

function Join() {
  const whatsapp = partnerHref(PARTNER_LINKS.PARTNER_WHATSAPP_URL)
  return (
    <section
      id="join"
      data-block="join"
      className="grid scroll-mt-28 items-center gap-x-16 gap-y-9 lg:grid-cols-[3fr_2fr]"
      style={{ borderRadius: 24, padding: 'clamp(28px, 5vw, 64px)', background: SALMON }}
    >
      {/* Heading ~60%, steps ~40% on a wide screen, so the heading takes at most three lines (tj, 2026-11-29). */}
      <div className="flex min-w-0 flex-col gap-4">
        <Eyebrow color="#FFFFFF">Join</Eyebrow>
        <h2
          className="f-display m-0"
          style={{ fontWeight: 700, fontSize: 'clamp(32px, 3.6vw, 48px)', lineHeight: 1.05, letterSpacing: '-.01em', color: '#FFFFFF' }}
        >
          One 20-minute call, then we start sending you clients.
        </h2>
        <div className="flex flex-wrap gap-3 pt-1">
          <NavyButton href={partnerHref(PARTNER_LINKS.PARTNER_CALL_URL)}>Book a 20-minute call</NavyButton>
          <GhostButton href={whatsapp} external={whatsapp !== JOIN_ANCHOR}>Message us on WhatsApp</GhostButton>
        </div>
      </div>
      <ol className="m-0 flex min-w-0 list-none flex-col gap-[10px] p-0">
        {JOIN_STEPS.map((step, i) => (
          <li key={step.lead} className="flex items-start gap-[18px]" style={{ padding: '18px 22px', borderRadius: 16, background: CREAM }}>
            <span aria-hidden="true" className="f-display w-7 flex-none" style={{ fontWeight: 600, fontSize: 22, color: SALMON }}>{i + 1}</span>
            <span className="f-body text-[16px]" style={{ lineHeight: 1.5, color: MUTED }}>
              <strong style={{ color: NAVY }}>{step.lead}</strong>{step.rest}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

export default function ForGuidesView({ inquiryCount }: { inquiryCount: number | null }) {
  return (
    <div className="f-body relative min-h-screen" style={{ background: '#F3EDE4', color: NAVY }}>
      <SiteNav cta={{ href: JOIN_ANCHOR, label: 'Become a partner' }} />
      <Hero inquiryCount={inquiryCount} />
      <main className="mx-auto flex flex-col gap-20 px-6 pt-16 md:gap-28 md:pt-[88px]" style={{ maxWidth: 1200 }}>
        <Why />
        <HowItWorks />
        <Faq />
        <Join />
      </main>
      <SiteFooter />
    </div>
  )
}
