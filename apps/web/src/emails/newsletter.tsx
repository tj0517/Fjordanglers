/**
 * The newsletter (FA-7.22): one mail made of what the panel holds — a top graphic, blocks, a
 * signature and a footer that is always there. Looks as approved by tj on 2026-12-23.
 *
 * Every text is rendered as text. A link stands in the mail only when it is https; a part that is not
 * filled in yet is left out, so the preview of an unfinished draft still shows a mail.
 */
import { Fragment, type CSSProperties, type ReactNode } from 'react'
import { Button, Img } from '@react-email/components'
import { SITE_URL } from '@fa/db/shared/site'
import {
  httpsUrl, paragraphsOf, SIGNATURE_NAMES, withUtm, type NewsletterBlock, type NewsletterDraft, type Signature,
} from '@fa/db/shared/newsletter/content'
import type { NewsletterFooter } from '@fa/db/shared/newsletter/footer'
import { CardSection, color, EmailLayout, Eyebrow, font, frame3d, grainCell, LAYOUT, Tiles, withBreaks } from './_shared'

/** Resend puts each recipient's own link here. */
export const UNSUBSCRIBE_URL = '{{{RESEND_UNSUBSCRIBE_URL}}}'

const ROLES: Record<Signature, string> = {
  krzychu: 'Co-founder, FjordAnglers', tymon: 'Co-founder, FjordAnglers', both: 'Co-founders, FjordAnglers',
}

export interface NewsletterEmailProps {
  draft:     NewsletterDraft
  footer:    NewsletterFooter
  /** For links to our own site: `2026-12-23-may-in-iceland`. */
  campaign:  string
  /** The composed "Photo + title", an own graphic, or null for the logo above the text. */
  hero:      { src: string; alt: string } | null
  imageUrl:  (path: string) => string
  assetBase?: string
}

/** On a phone the two largest texts are smaller; clients that ignore this show them at full size. */
const MOBILE_CSS = '\n@media only screen and (max-width: 480px) { .fa-big { font-size: 31px !important; } .fa-number { font-size: 36px !important; } }'

const SIDE = '44px'
const heading: CSSProperties = { margin: 0, fontFamily: font.display, fontWeight: 700, letterSpacing: '-.01em', color: color.navy }
const body: CSSProperties = { margin: '0 0 16px', fontFamily: font.body, fontSize: '17px', lineHeight: '28px', color: color.text }

const linkOf = (value: string, campaign: string): string | null => {
  const url = httpsUrl(value)
  return url == null ? null : withUtm(url, campaign)
}

function Cta({ href, children }: { href: string | null; children: string }) {
  if (href == null || children.trim() === '') return null
  return (
    <Button href={href} style={{ ...frame3d(color.navy), backgroundColor: color.button, color: color.white, fontFamily: font.body, fontSize: '16px', lineHeight: '22px', fontWeight: 700, textDecoration: 'none', padding: '14px 26px', borderRadius: '12px' }}>
      {children}
    </Button>
  )
}

function Picture({ src, alt, href = null }: { src: string; alt: string; href?: string | null }) {
  const img = <Img src={src} alt={alt} width={512} style={{ display: 'block', width: '100%', height: 'auto', borderRadius: '14px' }} />
  return href == null ? img : <a href={href}>{img}</a>
}

function Block({ block, campaign, imageUrl, assetBase }: { block: NewsletterBlock; campaign: string; imageUrl: (path: string) => string; assetBase: string }): ReactNode {
  switch (block.kind) {
    case 'text':
      return (
        <CardSection padding={`0 ${SIDE} 18px`}>
          {block.heading.trim() !== '' && <h2 style={{ ...heading, fontSize: '26px', lineHeight: '33px', paddingBottom: '12px' }}>{block.heading}</h2>}
          {paragraphsOf(block.text).map((parts, i) => (
            <p key={i} style={body}>
              {parts.map((part, j) => part.link == null
                ? <Fragment key={j}>{withBreaks(part.text)}</Fragment>
                : <a key={j} href={withUtm(part.link, campaign)} style={{ color: color.button, fontWeight: 700, textDecoration: 'underline' }}>{part.text}</a>)}
            </p>
          ))}
        </CardSection>
      )
    case 'article':
      return (
        <CardSection padding={`0 ${SIDE} 40px`}>
          {block.image != null && <Picture src={imageUrl(block.image.path)} alt={block.alt} href={linkOf(block.link, campaign)} />}
          <h2 style={{ ...heading, fontSize: '25px', lineHeight: '31px', padding: '20px 0 8px' }}>{block.title}</h2>
          {block.description.trim() !== '' && <p style={{ margin: 0, fontFamily: font.body, fontSize: '16px', lineHeight: '26px', color: color.meta, paddingBottom: '18px' }}>{withBreaks(block.description)}</p>}
          <Cta href={linkOf(block.link, campaign)}>{block.button}</Cta>
        </CardSection>
      )
    case 'picture':
      return block.image == null ? null : (
        <CardSection padding={`0 ${SIDE} 38px`}>
          <Picture src={imageUrl(block.image.path)} alt={block.alt} href={linkOf(block.link, campaign)} />
          {block.caption.trim() !== '' && <p style={{ margin: 0, fontFamily: font.body, fontSize: '14px', lineHeight: '21px', color: color.meta, paddingTop: '10px' }}>{withBreaks(block.caption)}</p>}
        </CardSection>
      )
    case 'dark':
      return (
        <>
          <table {...LAYOUT} bgcolor={color.navy} style={{ backgroundColor: color.navy }}>
            <tbody>
              <tr>
                <td className="fa-pad" style={{ ...grainCell(assetBase, 'email-grain-steps.jpg'), padding: `42px ${SIDE}`, fontFamily: font.body }}>
                  {block.eyebrow.trim() !== '' && <Eyebrow onDark>{block.eyebrow}</Eyebrow>}
                  <h2 className="fa-big" style={{ ...heading, color: color.white, fontSize: '38px', lineHeight: 1.14, letterSpacing: '-.015em' }}>{block.title}</h2>
                  {block.text.trim() !== '' && <p style={{ margin: '14px 0 0', fontSize: '16px', lineHeight: '26px', color: color.onDark }}>{withBreaks(block.text)}</p>}
                </td>
              </tr>
            </tbody>
          </table>
          <Gap height={38} />
        </>
      )
    case 'numbers':
      return (
        <CardSection padding={`0 ${SIDE} 38px`}>
          <table {...LAYOUT} bgcolor={color.cream} style={{ backgroundColor: color.cream, borderRadius: '16px', borderCollapse: 'separate' }}>
            <tbody>
              <tr>
                {block.items.map((item, i) => (
                  <td key={i} width={`${Math.floor(100 / block.items.length)}%`} style={{ verticalAlign: 'top', padding: `26px ${i === block.items.length - 1 ? '26px' : '6px'} 26px ${i === 0 ? '26px' : '6px'}`, fontFamily: font.body }}>
                    <div className="fa-number" style={{ fontFamily: font.display, fontWeight: 700, fontSize: '50px', lineHeight: 1, letterSpacing: '-.02em', color: color.navy }}>{item.value}</div>
                    <div style={{ fontSize: '14px', lineHeight: '20px', color: color.text, paddingTop: '8px' }}>{item.label}</div>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </CardSection>
      )
    case 'trip':
      return (
        <CardSection padding={`0 ${SIDE} 40px`}>
          <table {...LAYOUT} style={{ ...frame3d(color.navy), borderCollapse: 'separate', borderRadius: '16px', backgroundColor: color.card }}>
            <tbody>
              <tr>
                <td style={{ padding: '22px 22px 18px', fontFamily: font.body }}>
                  <h2 style={{ ...heading, letterSpacing: 0, fontSize: '25px', lineHeight: '30px', paddingBottom: '14px' }}>{block.title}</h2>
                  <Tiles tiles={block.tiles} minGap="10px" />
                </td>
              </tr>
              <tr>
                <td style={{ borderTop: `1.5px dashed ${color.line}`, padding: '18px 22px 20px' }}>
                  <Cta href={linkOf(block.link, campaign)}>{block.button}</Cta>
                </td>
              </tr>
            </tbody>
          </table>
        </CardSection>
      )
    case 'button':
      return <CardSection padding={`0 ${SIDE} 40px`}><Cta href={linkOf(block.link, campaign)}>{block.text}</Cta></CardSection>
  }
}

const Gap = ({ height }: { height: number }) => (
  <table {...LAYOUT}><tbody><tr><td style={{ height: `${height}px`, fontSize: 0, lineHeight: 0 }}>&nbsp;</td></tr></tbody></table>
)

export function NewsletterEmail({ draft, footer, campaign, hero, imageUrl, assetBase = SITE_URL }: NewsletterEmailProps) {
  return (
    <EmailLayout
      preview={draft.inboxText}
      hero={hero == null ? null : { ...hero, height: null }}
      logo={hero == null}
      mobileCss={MOBILE_CSS}
      assetBase={assetBase}
      footer={
        <>
          <p style={{ margin: '14px 0 0', fontFamily: font.body, fontSize: '14px', lineHeight: '22px', color: color.onDark }}>
            {withBreaks(footer.footerReason)}
            <br />
            <a href={UNSUBSCRIBE_URL} style={{ color: color.peach, textDecoration: 'underline' }}>{footer.footerUnsubscribe}</a>
          </p>
          <p style={{ margin: '14px 0 0', fontFamily: font.body, fontSize: '12px', lineHeight: '18px', color: color.onDarkSoft }}>{withBreaks(footer.footerCompany)}</p>
        </>
      }
    >
      <Gap height={38} />
      {draft.content.blocks.map(block => <Block key={block.id} block={block} campaign={campaign} imageUrl={imageUrl} assetBase={assetBase} />)}
      <CardSection padding={`4px ${SIDE} 42px`}>
        <table role="presentation" cellPadding={0} cellSpacing={0} border={0}>
          <tbody>
            <tr>
              <td style={{ verticalAlign: 'middle', paddingRight: '16px' }}>
                <Img src={`${assetBase}/brand/sygnet.png`} width={56} alt="" style={{ display: 'block', width: '56px', height: 'auto' }} />
              </td>
              <td style={{ verticalAlign: 'middle' }}>
                <div style={{ fontFamily: font.display, fontWeight: 700, fontSize: '22px', lineHeight: '28px', color: color.navy }}>{SIGNATURE_NAMES[draft.signature]}</div>
                <div style={{ fontFamily: font.body, fontSize: '14px', lineHeight: '20px', color: color.meta }}>{ROLES[draft.signature]}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </CardSection>
    </EmailLayout>
  )
}

/** The whole newsletter as plain text, for mailboxes that show no HTML. */
export function newsletterText({ draft, footer, campaign, hero }: Pick<NewsletterEmailProps, 'draft' | 'footer' | 'campaign' | 'hero'>): string {
  const rows = (...parts: (string | null)[]) => parts.map(part => part?.trim() ?? '').filter(part => part !== '').join('\n')
  const cta = (label: string, link: string) => {
    const url = linkOf(link, campaign)
    return url == null || label.trim() === '' ? null : `${label}: ${url}`
  }
  const blocks = draft.content.blocks.map(block => {
    switch (block.kind) {
      case 'text': return [block.heading.trim(), ...paragraphsOf(block.text).map(parts => parts.map(part => part.link == null ? part.text : `${part.text} (${withUtm(part.link, campaign)})`).join(''))].filter(p => p !== '').join('\n\n')
      case 'article': return rows(block.title, block.description, cta(block.button, block.link))
      case 'picture': return block.image == null ? '' : rows(block.alt === '' ? null : `[${block.alt}]`, block.caption, linkOf(block.link, campaign))
      case 'dark': return rows(block.eyebrow, block.title, block.text)
      case 'numbers': return rows(...block.items.map(item => `${item.value} ${item.label}`))
      case 'trip': return rows(block.title, ...block.tiles.map(tile => `${tile.label}: ${tile.value}`), cta(block.button, block.link))
      case 'button': return rows(cta(block.text, block.link))
    }
  })
  return [
    hero?.alt ?? '',
    ...blocks,
    `${SIGNATURE_NAMES[draft.signature]}\n${ROLES[draft.signature]}`,
    `--\n${footer.footerReason}\n${footer.footerUnsubscribe}: ${UNSUBSCRIBE_URL}`,
    footer.footerCompany,
  ].map(part => part.trim()).filter(part => part !== '').join('\n\n') + '\n'
}
