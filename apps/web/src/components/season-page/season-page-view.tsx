/**
 * The season page (FA-7.20): /2027 and its preview. Every word comes from `texts` (panel → "2027 page");
 * the layout and the line drawn over the hero photo are here. The crew block is drawn only while its offer lasts.
 */
import Image from 'next/image'
import Link from 'next/link'
import { crewOfferOpen, seasonMonths, type SeasonPageTexts } from '@fa/db/shared/season-page/texts'
import { SiteFooter } from '@/components/layout/footer'
import { SiteNav } from '@/components/layout/nav'
import { MonthLine } from './month-line'
import { SignUpForm } from './sign-up-form'
import s from './season-page.module.css'

/** Starts at the rod tip in the photo (907, 322) and leaves the page on the right. Drawn for this photo only. */
const CAST = 'M907 322C800 286 640 300 612 236C586 176 700 128 900 150C1130 176 1260 268 1440 214C1560 180 1650 128 1800 120'

/** The site's own menu and footer stay outside `.page`, whose resets would reach into them. */
function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="f-body relative min-h-screen" style={{ background: '#F3EDE4' }}>
      <SiteNav />
      <div className={s.page}>{children}</div>
      <SiteFooter />
    </div>
  )
}

export function SeasonPageView({ texts: t }: { texts: SeasonPageTexts }) {
  return (
    <Frame>
      <header className={s.hero} data-block="hero">
        <div className={s.scene}>
          <Image src="/season/2027-hero.jpg" alt="An angler casting on a calm lake" fill priority sizes="(max-width: 860px) 270vw, 100vw" />
          <svg viewBox="0 0 1715 1080" aria-hidden="true"><path pathLength="1" d={CAST} /></svg>
        </div>
        <div className={`${s.wrap} ${s.front}`}>
          <div className={s.htext}>
            <h1 className={s.pre}>{t.heroTitle}</h1>
            <div><p>{t.heroText}</p><a className={`${s.btn} b3d-cr`} href="#signup">{t.heroButton}</a></div>
          </div>
        </div>
      </header>

      <main>
        <section className={`${s.wrap} ${s.one}`}>
          <div><h2>{t.oneHeading}</h2><p>{t.oneText}</p></div>
          <div className={s.nums}>
            {([[t.stat1Number, t.stat1Label], [t.stat2Number, t.stat2Label], [t.stat3Number, t.stat3Label]] as const).map(([number, label]) => (
              <div key={label}><div className={s.big}>{number}</div><span>{label}</span></div>
            ))}
          </div>
        </section>

        {crewOfferOpen(t) && (
          <section className={`${s.wrap} ${s.crewBox}`} id="crew">
            <div className={s.crew}>
              <div className={`${s.big} ${s.off}`}>{t.crewAmount}<span>{t.crewAmountLabel}</span></div>
              <div>
                <h2>{t.crewHeading}</h2>
                <p className={s.lead}>{t.crewText}</p>
                <SignUpForm list="season_one_crew" label={t.crewEmailLabel} button={t.crewButton} buttonClass="b3d-cr" consent={t.crewConsent} done={t.crewDone} />
              </div>
            </div>
          </section>
        )}

        <section className={`${s.wrap} ${s.news}`}>
          <h2 className={s.pre}>{t.planHeading}</h2>
          <div><p>{t.planText}</p><a href="#signup">{t.planLink}</a></div>
        </section>

        <section className={s.year}>
          <div className={s.wrap}>
            <div className={s.yh}><h2>{t.monthsHeading}</h2><p>{t.monthsText}</p></div>
            <MonthLine months={seasonMonths(t)} tripsLabel={t.monthsLink} fresh={{ heading: t.newHeading, text: t.newText, link: t.newLink }} />
          </div>
        </section>

        <section className={`${s.wrap} ${s.sign}`} id="signup">
          <div className={s.ticket}>
            <div className={s.paper} aria-hidden="true"><i /></div>
            <div className={s.tl}>
              <h2>{t.signHeading}</h2>
              <p>{t.signText}</p>
              <SignUpForm list="news" label={t.signEmailLabel} button={t.signButton} buttonClass="b3d" consent={t.signConsent} done={t.signDone} />
            </div>
            <div className={s.stub}>
              <Image src="/brand/white-logo.png" alt="FjordAnglers" width={166} height={32} unoptimized />
              <div style={{ width: '100%' }}>
                <span className={s.big}>{t.ticketNumber}</span>
                <svg viewBox="0 0 240 34" preserveAspectRatio="none" aria-hidden="true"><path d="M4 26C44 2 78 4 112 18S186 34 236 6" /></svg>
              </div>
              <p className={s.pre}>{t.ticketText}</p>
            </div>
          </div>
          <div className={s.ask}>
            <div className={s.sig}>
              <Image src="/brand/sygnet.png" alt="" width={56} height={42} unoptimized />
              <div><b>{t.signatureName}</b><span>{t.signatureRole}</span></div>
            </div>
            <p>{t.askText} <Link href="/trips">{t.askLink}</Link></p>
          </div>
        </section>
      </main>
    </Frame>
  )
}

/** The page behind the link in the confirmation mail: one message, and the button while there is something to confirm. */
export function SignupMessage({ heading, text, children }: { heading: string; text: string; children?: React.ReactNode }) {
  return (
    <Frame>
      <main className={s.wrap} style={{ maxWidth: 620, padding: '150px 0 60px' }}>
        <h1 style={{ fontSize: 'clamp(44px, 8vw, 76px)', lineHeight: 1, marginBottom: 18 }}>{heading}</h1>
        <p style={{ fontSize: 18.5, marginBottom: 28 }}>{text}</p>
        {children}
      </main>
    </Frame>
  )
}
