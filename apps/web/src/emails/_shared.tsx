/**
 * _shared.tsx — the look of every FA e-mail (FA-7.19): the tokens of docs/design/iceland-2026-12/STYLE.md
 * §1–§3, the two layouts (client and team) and the blocks they are built from.
 *
 * Built for mail clients: tables, inline styles, no flex or grid. The grain of the dark blocks is
 * baked into a JPG set as the background of a table cell, with navy underneath for clients that do
 * not draw it. The logo is always an image from /brand — never text set in a font.
 *
 * Every image address starts with `assetBase`: the public site for a mail that goes out, the
 * rendering site's own address for a preview (so a preview shows images that are not live yet).
 */

import { Fragment, type CSSProperties, type ReactNode } from 'react'
import { Body, Button, Head, Html, Img, Preview } from '@react-email/components'
import { SITE_URL } from '@fa/db/shared/site'
import type { EmailSteps } from '@fa/db/shared/email-templates/templates'
import type { FilledPart } from '@fa/db/shared/email-templates/variables'

// ─── Tokens (STYLE §1, §2) ────────────────────────────────────────────────────

export const color = {
  cream: '#F3EDE4',
  card: '#FDFAF7',
  navy: '#0A2E4D',
  orange: '#E67E50',
  /** Fill of a main button, with white or cream text. */
  button: '#D9703F',
  peach: '#F6B596',
  beige: '#E9DFCF',
  line: '#E3DBCE',
  text: '#33485C',
  meta: '#4F6275',
  white: '#FFFFFF',
  onDark: '#EEF2F5',
  onDarkSoft: '#C9D6E2',
} as const

export const font = {
  display: 'Fraunces, Georgia, serif',
  body: "'DM Sans', Arial, sans-serif",
} as const

/** The 3D frame (STYLE §3): thin on top and left, thick on the right and bottom. */
export function frame3d(frameColor: string): CSSProperties {
  return { border: `1.5px solid ${frameColor}`, borderRightWidth: '5px', borderBottomWidth: '5px' }
}

/** A layout table: no spacing of its own, never announced as a data table. */
export const LAYOUT = { role: 'presentation', width: '100%', cellPadding: 0, cellSpacing: 0, border: 0 } as const

/** Narrow screens: less air at the sides, a smaller heading, the three team tiles one under another. */
const MOBILE_CSS = `
@media only screen and (max-width: 480px) {
  .fa-outer { padding: 20px 10px 28px !important; }
  .fa-pad { padding-left: 22px !important; padding-right: 22px !important; }
  .fa-h1 { font-size: 27px !important; }
  .fa-stack { display: block !important; width: auto !important; margin-bottom: 10px !important; }
  .fa-stack-gap { display: none !important; }
}`

const bodyStyle: CSSProperties = {
  margin: 0,
  padding: 0,
  backgroundColor: color.cream,
  fontFamily: font.body,
  color: color.navy,
}

const tagStyle: CSSProperties = {
  display: 'inline-block',
  fontSize: '11.5px',
  lineHeight: '14px',
  fontWeight: 700,
  letterSpacing: '.07em',
  textTransform: 'uppercase',
  padding: '6px 9px',
  borderRadius: '5px',
  backgroundColor: color.beige,
  color: color.navy,
}

const refStyle: CSSProperties = {
  fontFamily: font.body,
  fontSize: '12px',
  lineHeight: '16px',
  fontWeight: 700,
  letterSpacing: '.1em',
  textTransform: 'uppercase',
  color: color.meta,
  whiteSpace: 'nowrap',
}

export const grainCell = (assetBase: string, file: string): CSSProperties => ({
  backgroundColor: color.navy,
  backgroundImage: `url(${assetBase}/brand/email/${file})`,
  backgroundSize: 'cover',
  backgroundPosition: 'center',
})

// ─── Client layout ────────────────────────────────────────────────────────────

export interface EmailHero {
  src: string
  alt: string
  /** Shown height; null: whatever the picture has. */
  height?: number | null
}

export function EmailLayout({
  preview,
  label = null,
  hero = null,
  logo = true,
  footer = null,
  mobileCss = '',
  assetBase = SITE_URL,
  children,
}: {
  /** The line a mailbox shows next to the subject. */
  preview: string
  /** Top right, beside the logo: a short reference, or a beige tag. */
  label?: { text: string; tag?: boolean } | null
  /** Photo across the top of the card (1200×480, shown 600×240). */
  hero?: EmailHero | null
  /** The logo above the card. Off when the hero carries it (a newsletter, FA-7.22). */
  logo?: boolean
  /** Under the logo of the footer, in place of the line about us and the button. */
  footer?: ReactNode
  /** More rules for narrow screens; in the head, the only place Gmail reads them. */
  mobileCss?: string
  assetBase?: string
  children: ReactNode
}) {
  return (
    <Html lang="en">
      <Head>
        <style>{MOBILE_CSS + mobileCss}</style>
      </Head>
      <Preview>{preview}</Preview>
      <Body style={bodyStyle}>
        <table {...LAYOUT} bgcolor={color.cream} style={{ backgroundColor: color.cream }}>
          <tbody>
            <tr>
              <td align="center" className="fa-outer" style={{ padding: '32px 16px 40px' }}>
                <table {...LAYOUT} width={600} style={{ width: '100%', maxWidth: '600px', borderCollapse: 'separate' }}>
                  <tbody>
                    {logo && (
                      <tr>
                        <td style={{ padding: '0 4px 20px' }}>
                          <table {...LAYOUT}>
                            <tbody>
                              <tr>
                                <td align="left" style={{ verticalAlign: 'middle' }}>
                                  <Img
                                    src={`${assetBase}/brand/dark-logo.png`}
                                    width={170}
                                    alt="FjordAnglers"
                                    style={{ display: 'block', width: '170px', height: 'auto' }}
                                  />
                                </td>
                                {label != null && (
                                  <td align="right" style={{ ...refStyle, verticalAlign: 'middle' }}>
                                    {label.tag === true ? <span style={tagStyle}>{label.text}</span> : label.text}
                                  </td>
                                )}
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td style={{ backgroundColor: color.card, border: `1px solid ${color.line}`, borderRadius: '16px' }}>
                        {hero != null && (
                          <Img
                            src={hero.src}
                            alt={hero.alt}
                            width={600}
                            height={hero.height === null ? undefined : hero.height ?? 240}
                            style={{ display: 'block', width: '100%', height: 'auto', borderRadius: '15px 15px 0 0' }}
                          />
                        )}
                        {children}
                      </td>
                    </tr>
                    <tr>
                      <td style={{ height: '20px', fontSize: 0, lineHeight: 0 }}>&nbsp;</td>
                    </tr>
                    <tr>
                      <td>
                        <table {...LAYOUT} bgcolor={color.navy} style={{ backgroundColor: color.navy, borderRadius: '16px', borderCollapse: 'separate' }}>
                          <tbody>
                            <tr>
                              <td
                                align="center"
                                style={{ ...grainCell(assetBase, 'email-grain-footer.jpg'), borderRadius: '16px', padding: '30px 32px' }}
                              >
                                <Img
                                  src={`${assetBase}/brand/white-logo.png`}
                                  width={160}
                                  alt="FjordAnglers"
                                  style={{ display: 'block', width: '160px', height: 'auto', margin: '0 auto' }}
                                />
                                {footer ?? (
                                  <>
                                    <p style={{ margin: '12px 0 14px', fontFamily: font.body, fontSize: '13.5px', lineHeight: '21px', color: color.onDark }}>
                                      Boutique fly fishing with local guides
                                      <br />
                                      Iceland · Norway · New Zealand · Patagonia
                                    </p>
                                    <Button
                                      href={SITE_URL}
                                      style={{
                                        ...frame3d(color.cream),
                                        backgroundColor: color.button,
                                        color: color.card,
                                        fontFamily: font.body,
                                        fontSize: '14px',
                                        fontWeight: 700,
                                        textDecoration: 'none',
                                        padding: '11px 20px',
                                        borderRadius: '10px',
                                      }}
                                    >
                                      fjordanglers.com
                                    </Button>
                                  </>
                                )}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </Body>
    </Html>
  )
}

/** A padded part of the card. */
export function CardSection({ padding = '36px 40px 40px', children }: { padding?: string; children: ReactNode }) {
  return (
    <table {...LAYOUT}>
      <tbody>
        <tr>
          <td className="fa-pad" style={{ padding, fontFamily: font.body }}>
            {children}
          </td>
        </tr>
      </tbody>
    </table>
  )
}

// ─── Text blocks ──────────────────────────────────────────────────────────────

export function Eyebrow({ children, onDark = false }: { children: ReactNode; onDark?: boolean }) {
  return (
    <p
      style={{
        margin: '0 0 12px',
        fontFamily: font.body,
        fontSize: '12px',
        lineHeight: '16px',
        fontWeight: 700,
        letterSpacing: '.12em',
        textTransform: 'uppercase',
        color: onDark ? color.peach : color.orange,
      }}
    >
      {children}
    </p>
  )
}

export function Title({ children }: { children: ReactNode }) {
  return (
    <h1
      className="fa-h1"
      style={{
        margin: '0 0 18px',
        fontFamily: font.display,
        fontWeight: 700,
        fontSize: '32px',
        lineHeight: 1.15,
        letterSpacing: '-.01em',
        color: color.navy,
      }}
    >
      {children}
    </h1>
  )
}

const paragraphStyle: CSSProperties = {
  margin: '0 0 18px',
  fontFamily: font.body,
  fontSize: '16px',
  lineHeight: '26px',
  color: color.text,
}

export function Para({ children, last = false }: { children: ReactNode; last?: boolean }) {
  return <p style={last ? { ...paragraphStyle, margin: 0 } : paragraphStyle}>{children}</p>
}

/** Line breaks of a text as <br>. Everything is rendered as text — nothing here is ever HTML. */
export function withBreaks(text: string): ReactNode {
  const lines = text.split('\n')
  return lines.map((line, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {line}
    </Fragment>
  ))
}

/** The paragraphs of a filled text. The reply-by date is set in bold navy, as in the design. */
export function FilledParagraphs({ paragraphs, lastFlush = false }: { paragraphs: FilledPart[][]; lastFlush?: boolean }) {
  return (
    <>
      {paragraphs.map((parts, i) => (
        <Para key={i} last={lastFlush && i === paragraphs.length - 1}>
          {parts.map((part, j) =>
            part.variable === 'replyBy'
              ? <strong key={j} style={{ color: color.navy }}>{part.text}</strong>
              : <Fragment key={j}>{withBreaks(part.text)}</Fragment>,
          )}
        </Para>
      ))}
    </>
  )
}

/** First line: the name. The lines under it: smaller and softer. */
export function Signature({ text }: { text: string }) {
  const [name, ...rest] = text.split('\n').map(line => line.trim()).filter(line => line !== '')
  if (name == null) return null
  return (
    <p style={{ margin: '18px 0 0', fontFamily: font.body, fontSize: '16px', lineHeight: '24px', color: color.navy }}>
      {name}
      {rest.map((line, i) => (
        <Fragment key={i}>
          <br />
          <span style={{ color: color.meta, fontSize: '14px' }}>{line}</span>
        </Fragment>
      ))}
    </p>
  )
}

/** The one main button of a mail: orange with the navy 3D frame. */
export function MainButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button
      href={href}
      style={{
        ...frame3d(color.navy),
        backgroundColor: color.button,
        color: color.white,
        fontFamily: font.body,
        fontSize: '16px',
        fontWeight: 700,
        textDecoration: 'none',
        padding: '15px 30px',
        borderRadius: '10px',
      }}
    >
      {children}
    </Button>
  )
}

// ─── Tiles and the ticket card ────────────────────────────────────────────────

interface Tile {
  label: string
  value: string
}

/** Small cream boxes side by side: a label and a value. `stackOnMobile` puts them under each other on a phone. */
export function Tiles({ tiles, valueSize = '16px', stackOnMobile = false, minGap }: { tiles: Tile[]; valueSize?: string; stackOnMobile?: boolean; minGap?: string }) {
  return (
    <table {...LAYOUT}>
      <tbody>
        <tr>
          {tiles.map((tile, i) => (
            <Fragment key={i}>
              {i > 0 && (
                <td className={stackOnMobile ? 'fa-stack-gap' : undefined} style={{ width: '10px', minWidth: minGap, fontSize: 0, lineHeight: 0 }}>
                  &nbsp;
                </td>
              )}
              <td
                className={stackOnMobile ? 'fa-stack' : undefined}
                width={`${Math.floor(100 / tiles.length)}%`}
                style={{ verticalAlign: 'top', backgroundColor: color.cream, borderRadius: '10px', padding: '12px 14px', fontFamily: font.body }}
              >
                <div style={{ fontSize: '11px', lineHeight: '14px', fontWeight: 700, letterSpacing: '.07em', textTransform: 'uppercase', color: color.meta }}>
                  {tile.label}
                </div>
                <div style={{ marginTop: '4px', fontSize: valueSize, lineHeight: '22px', fontWeight: 700, color: color.navy }}>
                  {tile.value}
                </div>
              </td>
            </Fragment>
          ))}
        </tr>
      </tbody>
    </table>
  )
}

export interface TicketCardProps {
  /** Beige tag, top left: what the card is ("Your request"). */
  tag: string
  /** Short number, top right. */
  refLabel?: string | null
  title: string
  tiles: Tile[]
  /** Under the dashed line: what is due, and the date or amount in orange. */
  row?: { label: string; value: string } | null
}

/** The ticket: a card with the 3D frame holding the request or booking at a glance. */
export function TicketCard({ tag, refLabel = null, title, tiles, row = null }: TicketCardProps) {
  return (
    <table {...LAYOUT} style={{ ...frame3d(color.navy), borderCollapse: 'separate', borderRadius: '16px', backgroundColor: color.card }}>
      <tbody>
        <tr>
          <td style={{ padding: '20px 22px 18px', fontFamily: font.body }}>
            <table {...LAYOUT}>
              <tbody>
                <tr>
                  <td align="left" style={{ verticalAlign: 'middle' }}>
                    <span style={tagStyle}>{tag}</span>
                  </td>
                  {refLabel != null && (
                    <td align="right" style={{ ...refStyle, verticalAlign: 'middle' }}>
                      {refLabel}
                    </td>
                  )}
                </tr>
              </tbody>
            </table>
            <p style={{ margin: '10px 0', fontFamily: font.display, fontWeight: 700, fontSize: '24px', lineHeight: 1.2, color: color.navy }}>
              {title}
            </p>
            <Tiles tiles={tiles} />
          </td>
        </tr>
        {row != null && (
          <tr>
            <td style={{ borderTop: `1.5px dashed ${color.line}`, padding: '14px 22px', fontFamily: font.body }}>
              <table {...LAYOUT}>
                <tbody>
                  <tr>
                    <td align="left" style={{ verticalAlign: 'middle', fontSize: '14px', lineHeight: '20px', color: color.text }}>
                      {row.label}
                    </td>
                    <td
                      align="right"
                      style={{ verticalAlign: 'middle', paddingLeft: '12px', fontSize: '14px', lineHeight: '20px', fontWeight: 700, color: color.orange, whiteSpace: 'nowrap' }}
                    >
                      {row.value}
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
        )}
      </tbody>
    </table>
  )
}

// ─── Steps on grain ───────────────────────────────────────────────────────────

/** The numbered steps on the dark grain block, across the whole card. The last circle is orange. */
export function GrainSteps({ steps, assetBase = SITE_URL }: { steps: EmailSteps; assetBase?: string }) {
  return (
    <table {...LAYOUT} bgcolor={color.navy} style={{ backgroundColor: color.navy }}>
      <tbody>
        <tr>
          <td className="fa-pad" style={{ ...grainCell(assetBase, 'email-grain-steps.jpg'), padding: '34px 40px 36px', fontFamily: font.body }}>
            {steps.eyebrow !== '' && <Eyebrow onDark>{steps.eyebrow}</Eyebrow>}
            <p style={{ margin: '0 0 18px', fontFamily: font.display, fontWeight: 700, fontSize: '24px', lineHeight: 1.2, color: color.white }}>
              {steps.title}
            </p>
            <table {...LAYOUT}>
              <tbody>
                {steps.items.map((item, i) => {
                  const last = i === steps.items.length - 1
                  return (
                    <Fragment key={i}>
                      {i > 0 && (
                        <tr>
                          <td colSpan={2} style={{ height: '14px', fontSize: 0, lineHeight: 0 }}>&nbsp;</td>
                        </tr>
                      )}
                      <tr>
                        <td width={30} style={{ width: '30px', verticalAlign: 'top' }}>
                          <div
                            style={{
                              width: '30px',
                              height: '30px',
                              lineHeight: '30px',
                              borderRadius: '15px',
                              textAlign: 'center',
                              fontSize: '14px',
                              fontWeight: 700,
                              backgroundColor: last ? color.orange : color.card,
                              color: last ? color.white : color.navy,
                            }}
                          >
                            {i + 1}
                          </div>
                        </td>
                        <td style={{ verticalAlign: 'top', paddingLeft: '14px', paddingTop: '3px', fontSize: '15px', lineHeight: '23px', color: color.onDarkSoft }}>
                          <strong style={{ color: color.white }}>{item.title}</strong> {item.text}
                        </td>
                      </tr>
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>
  )
}

// ─── Team layout ──────────────────────────────────────────────────────────────

export interface TeamLayoutProps {
  preview: string
  /** The type of the mail, top right. Orange: something to do. Beige: for information. */
  tag: string
  tagTone: 'action' | 'info'
  title: string
  /** One line under the title. */
  meta?: ReactNode
  tiles: Tile[]
  /** Between the tiles and the button. */
  children?: ReactNode
  /** The one button: into the admin panel. */
  adminUrl: string
  assetBase?: string
}

/** Mails for the team: navy TEAM bar, type tag, title, three tiles, one button into the admin. */
export function TeamLayout({ preview, tag, tagTone, title, meta, tiles, children, adminUrl, assetBase = SITE_URL }: TeamLayoutProps) {
  const typeTag: CSSProperties = tagTone === 'action'
    ? { ...tagStyle, backgroundColor: color.orange, color: color.white }
    : tagStyle
  return (
    <Html lang="en">
      <Head>
        <style>{MOBILE_CSS}</style>
      </Head>
      <Preview>{preview}</Preview>
      <Body style={bodyStyle}>
        <table {...LAYOUT} bgcolor={color.cream} style={{ backgroundColor: color.cream }}>
          <tbody>
            <tr>
              <td align="center" className="fa-outer" style={{ padding: '32px 16px 40px' }}>
                <table
                  {...LAYOUT}
                  width={600}
                  style={{ width: '100%', maxWidth: '600px', borderCollapse: 'separate', backgroundColor: color.card, border: `1px solid ${color.line}`, borderRadius: '16px' }}
                >
                  <tbody>
                    <tr>
                      <td className="fa-pad" style={{ backgroundColor: color.navy, borderRadius: '15px 15px 0 0', padding: '18px 28px' }}>
                        <table {...LAYOUT}>
                          <tbody>
                            <tr>
                              <td align="left" style={{ verticalAlign: 'middle' }}>
                                <table role="presentation" cellPadding={0} cellSpacing={0} border={0}>
                                  <tbody>
                                    <tr>
                                      <td style={{ verticalAlign: 'middle' }}>
                                        <Img
                                          src={`${assetBase}/brand/white-logo.png`}
                                          width={140}
                                          alt="FjordAnglers"
                                          style={{ display: 'block', width: '140px', height: 'auto' }}
                                        />
                                      </td>
                                      <td style={{ verticalAlign: 'middle', paddingLeft: '12px', fontFamily: font.body, fontSize: '12px', lineHeight: '16px', fontWeight: 700, letterSpacing: '.12em', color: color.onDarkSoft }}>
                                        TEAM
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                              <td align="right" style={{ verticalAlign: 'middle', fontFamily: font.body, whiteSpace: 'nowrap' }}>
                                <span style={typeTag}>{tag}</span>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td className="fa-pad" style={{ padding: '28px', fontFamily: font.body }}>
                        <p style={{ margin: '0 0 6px', fontFamily: font.display, fontWeight: 700, fontSize: '24px', lineHeight: 1.2, color: color.navy }}>
                          {title}
                        </p>
                        {meta != null && (
                          <p style={{ margin: '0 0 18px', fontSize: '14px', lineHeight: '20px', color: color.meta }}>{meta}</p>
                        )}
                        <Tiles tiles={tiles} valueSize="15px" stackOnMobile />
                        {children}
                        <div style={{ marginTop: '18px' }}>
                          <Button
                            href={adminUrl}
                            style={{
                              ...frame3d(color.navy),
                              backgroundColor: color.button,
                              color: color.white,
                              fontFamily: font.body,
                              fontSize: '15px',
                              fontWeight: 700,
                              textDecoration: 'none',
                              padding: '13px 24px',
                              borderRadius: '10px',
                            }}
                          >
                            Open in admin
                          </Button>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </Body>
    </Html>
  )
}

/** A cream box inside a team mail: a client's message, a note. */
export function TeamNote({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div style={{ marginTop: '18px', backgroundColor: color.cream, borderRadius: '10px', padding: '14px 16px', fontFamily: font.body, fontSize: '14.5px', lineHeight: '22px', color: color.text }}>
      {label != null && <strong style={{ color: color.navy }}>{label} </strong>}
      {children}
    </div>
  )
}

/** Bold navy inside a meta line or a note. */
export function Strong({ children }: { children: ReactNode }) {
  return <strong style={{ color: color.navy }}>{children}</strong>
}
