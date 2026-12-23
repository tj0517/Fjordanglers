/**
 * The hero photo of /2027 with the cast drawn over it, shared with the page behind the confirmation link.
 * Until the lights' last day (panel → "2027 page") the line carries Christmas bulbs and it snows, as in
 * the Christmas mail of 2026.
 */
import Image from 'next/image'
import { lightsOn, type SeasonPageTexts } from '@fa/db/shared/season-page/texts'
import s from './season-page.module.css'

/** Starts at the rod tip in the photo (907, 322) and leaves the page on the right. Drawn for this photo only. */
const CAST = 'M907 322C800 286 640 300 612 236C586 176 700 128 900 150C1130 176 1260 268 1440 214C1560 180 1650 128 1800 120'

/** Points on CAST every 62 units from the rod tip: where the bulbs hang. Measured with getPointAtLength; a new CAST needs new ones. */
const BULBS = [[847, 307], [786, 297], [724, 289], [664, 275], [614, 240], [627, 185], [682, 159], [743, 148], [805, 145], [867, 147], [929, 154], [990, 164], [1051, 177], [1111, 192], [1171, 208], [1231, 221], [1293, 229], [1355, 230], [1416, 220], [1475, 203], [1534, 183], [1593, 163], [1652, 144], [1712, 130]] as const
const BULB_COLORS = ['#E67E50', '#F6B596', '#FDFAF7'] as const

/** The same snow on every render: the server and the browser must agree on it. */
const FLAKES = Array.from({ length: 90 }, (_, i) => {
  const part = (step: number) => (i * step) % 1
  const size = part(0.7548)
  return { x: Math.round(part(0.6180) * 1715), y: Math.round(part(0.5698) * 1080), r: +(1.3 + size * size * 3.6).toFixed(1), seconds: +(15 - size * 7).toFixed(1), delay: -+(part(0.3247) * 15).toFixed(1) }
})

export function CastScene({ texts, alt, sizes }: { texts: SeasonPageTexts; alt: string; sizes: string }) {
  const lights = lightsOn(texts)
  return (
    <div className={s.scene}>
      <Image src="/season/2027-hero.jpg" alt={alt} fill priority sizes={sizes} />
      <svg viewBox="0 0 1715 1080" aria-hidden="true">
        <path className={s.cast} pathLength="1" d={CAST} />
        {lights && (
          <>
            <defs>
              <radialGradient id="bulb-glow"><stop offset="0" stopColor="#FFD9B8" stopOpacity=".95" /><stop offset=".3" stopColor="#E67E50" stopOpacity=".5" /><stop offset="1" stopColor="#E67E50" stopOpacity="0" /></radialGradient>
            </defs>
            {BULBS.map(([x, y], i) => (
              <g key={x} className={s.bulb} style={{ animationDelay: `${(0.5 + i * 0.08).toFixed(2)}s` }}>
                <circle className={s.glow} cx={x} cy={y + 17} r="50" fill="url(#bulb-glow)" style={{ animationDelay: `${-(i % 3) * 0.9}s` }} />
                <rect x={x - 3.5} y={y} width="7" height="8" rx="2" fill="#071624" />
                <path d={`M${x} ${y + 7}c8 3 9 14 0 23c-9 -9 -8 -20 0 -23z`} fill={BULB_COLORS[i % 3]} />
              </g>
            ))}
            {FLAKES.map((flake, i) => (
              <circle key={i} className={s.flake} cx={flake.x} cy={flake.y} r={flake.r} style={{ animationDuration: `${flake.seconds}s`, animationDelay: `${flake.delay}s` }} />
            ))}
          </>
        )}
      </svg>
    </div>
  )
}
