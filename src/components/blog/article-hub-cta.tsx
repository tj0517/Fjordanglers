/**
 * "<Country> hub" — the CTA that sends a reader of a country's article to that country's hub
 * (FA-1.97). Since FA-7.03 it is the orange bar of STYLE §4.3/§6: white text, the navy 3D edge, a
 * light button with a navy outline inside. The fill is SALMON_CTA, not SALMON, for the same reason as
 * the buttons (white on it is 3.3:1, on SALMON 2.8:1 — D1). No hub for the post's country (or a
 * general post), no block. The hub's own title is the heading; the line under it is the same for
 * every hub.
 */

import { PLAN_YOUR_TRIP_HREF } from '@/components/layout/nav'
import { Eyebrow, GhostButton, SALMON_CTA, SecondaryButton } from '@/components/site/ui'

export function ArticleHubCta({ hub, country }: { hub: { slug: string; label: string } | null; country: string | null }) {
  if (hub == null) return null

  const place = country?.trim() ?? ''

  return (
    <section
      data-block="article-hub"
      className="b3d flex flex-wrap items-center justify-between gap-6"
      style={{ borderRadius: 20, padding: '32px clamp(22px, 4vw, 44px)', background: SALMON_CTA }}
    >
      <div className="flex max-w-[620px] flex-[1_1_420px] flex-col gap-[10px]">
        <Eyebrow color="#FFFFFF">{place !== '' ? `${place} hub` : 'Destination hub'}</Eyebrow>
        <h2
          className="f-display m-0"
          style={{ fontWeight: 700, fontSize: 'clamp(26px, 3vw, 32px)', lineHeight: 1.12, letterSpacing: '-.01em', color: '#FFFFFF' }}
        >
          {hub.label}
        </h2>
        <p className="f-body m-0 text-[17px]" style={{ lineHeight: 1.55, color: '#FFFFFF' }}>
          Seasons, species and every trip in one place.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <SecondaryButton href={`/${hub.slug}`}>{place !== '' ? `Open the ${place} hub` : 'Open the hub'}</SecondaryButton>
        <GhostButton href={PLAN_YOUR_TRIP_HREF}>Plan your trip</GhostButton>
      </div>
    </section>
  )
}
