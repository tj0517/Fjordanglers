/**
 * The season page (FA-7.20): /2027 and its preview. Every word comes from `texts` (panel → "2027 page");
 * the layout is here, the hero photo with its line in cast-scene.tsx. The crew block is drawn only while its offer lasts.
 */
import Image from 'next/image'
import Link from 'next/link'
import type { SignupLink } from '@fa/db/newsletter'
import { crewOfferOpen, SEASON_PAGE_PATH, seasonMonths, type SeasonPageTexts } from '@fa/db/shared/season-page/texts'
import { SiteFooter } from '@/components/layout/footer'
import { SiteNav } from '@/components/layout/nav'
import { CastScene } from './cast-scene'
import { MonthLine } from './month-line'
import { SignUpForm } from './sign-up-form'
import s from './season-page.module.css'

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

const Signature = ({ texts: t }: { texts: SeasonPageTexts }) => (
  <div className={s.sig}>
    <Image src="/brand/sygnet.png" alt="" width={56} height={42} unoptimized />
    <div><b>{t.signatureName}</b><span>{t.signatureRole}</span></div>
  </div>
)

export function SeasonPageView({ texts: t }: { texts: SeasonPageTexts }) {
  return (
    <Frame>
      <header className={s.hero} data-block="hero">
        <CastScene texts={t} alt="An angler casting on a calm lake" sizes="(max-width: 860px) 270vw, 100vw" />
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
            <Signature texts={t} />
            <p>{t.askText} <Link href="/trips">{t.askLink}</Link></p>
          </div>
        </section>
      </main>
    </Frame>
  )
}

/** One half of the torn ticket: its paper, with the perforation left along the tear. */
const Half = () => <div className={s.half} aria-hidden="true"><i /></div>

/**
 * The page behind the link in the confirmation mail: the season ticket on the water of the hero photo.
 * Whole while there is something to confirm, its stub torn off once confirmed, faded for an old link.
 * A season one crew sign-up carries its discount on the stub while the offer lasts.
 */
export function SignupMessage({ state, list, texts: t, heading, text, children }: {
  state: SignupLink['state']
  list: SignupLink['list']
  texts: SeasonPageTexts
  heading: string
  text: string
  children?: React.ReactNode
}) {
  const crew = list === 'season_one_crew' && crewOfferOpen(t)
  const torn = state === 'confirmed'
  return (
    <Frame>
      <main className={s.gate}>
        <CastScene key={state} texts={t} alt="" sizes="(max-width: 860px) 1120px, 150vw" />
        <div className={`${s.ticket} ${s.pass} ${torn ? s.torn : ''} ${state === 'invalid' ? s.old : ''}`}>
          {!torn && <div className={s.paper} aria-hidden="true"><i /></div>}
          <div className={s.tl}>
            {torn && <Half />}
            <h1>{heading}</h1>
            <p>{text}</p>
            {children}
            {state === 'invalid' && <Link className={`${s.btn} b3d`} href={`${SEASON_PAGE_PATH}#signup`}>{t.heroButton}</Link>}
            {torn && (
              <>
                <div className={s.end}>
                  <Link className={`${s.btn} b3d`} href="/trips">{t.askLink}</Link>
                  <Signature texts={t} />
                </div>
              </>
            )}
          </div>
          <div className={s.piece}>
            {torn && <Half />}
            <div className={s.stub}>
              <Image src="/brand/white-logo.png" alt="FjordAnglers" width={166} height={32} unoptimized />
              <div style={{ width: '100%' }}>
                <span className={s.big}>{crew ? t.crewAmount : t.ticketNumber}</span>
                <svg viewBox="0 0 240 34" preserveAspectRatio="none" aria-hidden="true"><path d="M4 26C44 2 78 4 112 18S186 34 236 6" /></svg>
              </div>
              <p className={s.pre}>{crew ? t.crewAmountLabel : t.ticketText}</p>
            </div>
          </div>
        </div>
      </main>
    </Frame>
  )
}
