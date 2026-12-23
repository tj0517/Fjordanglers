/** The newsletter as a mail (FA-7.22): what is always in it, what never gets in, and its plain-text twin. */
import { createElement } from 'react'
import { render } from '@react-email/components'
import { describe, expect, it } from 'vitest'
import { EMPTY_HERO, newBlock, type BlockKind, type NewsletterBlock, type NewsletterDraft } from '@fa/db/shared/newsletter/content'
import { NewsletterEmail, newsletterText, UNSUBSCRIBE_URL } from '../newsletter'

const IMAGE = { path: 'mail/11111111-1111-4111-8111-111111111111.jpg', bytes: 1000 }
const LINK = 'https://fjordanglers.com/blog/may-in-iceland'
const FOOTER = { footerReason: 'You get this e-mail because you signed up.', footerUnsubscribe: 'Unsubscribe', footerCompany: 'FjordAnglers, Test Owner\n1 Test Street, Testtown' }
const FULL: Record<BlockKind, NewsletterBlock> = {
  text:    { id: 'text', kind: 'text', heading: 'TEXT-HEAD', text: 'First TEXT-BODY\nsecond line\n\nRead [the guide](https://fjordanglers.com/x) or [else](https://example.com/y).' },
  article: { id: 'article', kind: 'article', image: IMAGE, alt: 'ART-ALT', title: 'ART-TITLE', description: 'ART-DESC', button: 'ART-BUTTON', link: LINK },
  picture: { id: 'picture', kind: 'picture', image: IMAGE, alt: 'PIC-ALT', caption: 'PIC-CAPTION', link: '' },
  dark:    { id: 'dark', kind: 'dark', eyebrow: 'DARK-LINE', title: 'DARK-TITLE', text: 'DARK-TEXT' },
  numbers: { id: 'numbers', kind: 'numbers', items: [{ label: 'NUM-LABEL', value: '12' }, { label: 'fish', value: '7' }] },
  trip:    { id: 'trip', kind: 'trip', title: 'TRIP-TITLE', tiles: [{ label: 'Season', value: 'TRIP-SEASON' }, { label: 'From', value: 'TRIP-PRICE' }], button: 'TRIP-BUTTON', link: LINK },
  button:  { id: 'button', kind: 'button', text: 'ONLY-BUTTON', link: LINK },
}
const KINDS = Object.keys(FULL) as BlockKind[]
const draftWith = (blocks: NewsletterBlock[], over: Partial<NewsletterDraft> = {}): NewsletterDraft =>
  ({ subject: 'May', inboxText: 'INBOX-TEXT', signature: 'krzychu', content: { hero: EMPTY_HERO, blocks }, ...over })

async function mailOf(draft: NewsletterDraft, hero: { src: string; alt: string } | null = null) {
  const props = { draft, footer: FOOTER, campaign: '2026-12-23-may', hero, imageUrl: (path: string) => `https://images.example.com/${path}` }
  return { html: await render(createElement(NewsletterEmail, props)), text: newsletterText(props) }
}

describe('what is always there', () => {
  it('every combination of blocks, with and without a graphic: the unsubscribe link and the company, in HTML and in text', async () => {
    for (let mask = 0; mask < 2 ** KINDS.length; mask++) {
      const blocks = KINDS.filter((_, i) => (mask >> i) & 1).map(kind => FULL[kind])
      const { html, text } = await mailOf(draftWith(blocks), mask % 2 === 0 ? null : { src: 'https://images.example.com/h.jpg', alt: 'H' })
      for (const part of [html, text]) {
        expect(part, `${mask}`).toContain(UNSUBSCRIBE_URL)
        expect(part, `${mask}`).toContain('FjordAnglers, Test Owner')
        expect(part, `${mask}`).toContain('1 Test Street, Testtown')
      }
      expect(html, `${mask}`).toContain(`href="${UNSUBSCRIBE_URL}"`)
    }
  }, 60_000)

  it('blocks nobody has filled in yet are no reason to lose the footer', async () => {
    const { html, text } = await mailOf(draftWith(KINDS.map(kind => newBlock(kind, kind)), { subject: '', inboxText: '' }))
    for (const part of [html, text]) { expect(part).toContain(UNSUBSCRIBE_URL); expect(part).toContain('Testtown') }
  })

  it('the text says everything the mail says', async () => {
    const { html, text } = await mailOf(draftWith(KINDS.map(kind => FULL[kind])), { src: 'https://images.example.com/h.jpg', alt: 'HERO-ALT' })
    for (const word of ['TEXT-HEAD', 'TEXT-BODY', 'ART-TITLE', 'ART-DESC', 'ART-BUTTON', 'PIC-ALT', 'PIC-CAPTION', 'DARK-LINE', 'DARK-TITLE', 'DARK-TEXT', 'NUM-LABEL', 'TRIP-TITLE', 'TRIP-SEASON', 'TRIP-PRICE', 'TRIP-BUTTON', 'ONLY-BUTTON', 'HERO-ALT', 'Krzychu', 'Co-founder']) {
      expect(html, word).toContain(word)
      expect(text, word).toContain(word)
    }
    expect(html).toContain('INBOX-TEXT')
  })

  it('the logo is the image file: above the text without a graphic, and in the footer always', async () => {
    const logos = (html: string) => html.match(/<img[^>]*logo[^>]*>/g)?.length ?? 0
    const [bare, topped] = [await mailOf(draftWith([FULL.text])), await mailOf(draftWith([FULL.text]), { src: 'https://images.example.com/h.jpg', alt: 'H' })]
    expect(logos(bare.html)).toBe(2)
    expect(logos(topped.html)).toBe(1)
  })
})

describe('what never gets in', () => {
  const EVIL = '<script>alert(1)</script><img src=x onerror=alert(1)>'
  it('RED: markup typed into any field is shown as text', async () => {
    const { html } = await mailOf(draftWith([
      { ...FULL.text, kind: 'text', heading: EVIL, text: EVIL }, { ...FULL.article, kind: 'article', image: IMAGE, alt: `"${EVIL}`, title: EVIL, description: EVIL, button: EVIL, link: LINK },
      { id: 'p', kind: 'picture', image: IMAGE, alt: `"${EVIL}`, caption: EVIL, link: '' }, { id: 'd', kind: 'dark', eyebrow: EVIL, title: EVIL, text: EVIL },
      { id: 'n', kind: 'numbers', items: [{ label: EVIL, value: EVIL }, { label: EVIL, value: EVIL }] },
      { id: 't', kind: 'trip', title: EVIL, tiles: [{ label: EVIL, value: EVIL }, { label: EVIL, value: EVIL }], button: EVIL, link: LINK }, { id: 'b', kind: 'button', text: EVIL, link: LINK },
    ], { inboxText: EVIL }), { src: 'https://images.example.com/h.jpg', alt: `"${EVIL}` })
    expect(html).not.toMatch(/<script/i)
    expect(html).not.toContain('<img src=x')
    expect(html).toContain('&lt;script&gt;')
  })

  it.each(['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'http://fjordanglers.com', '//evil.example', 'https://user:pw@evil.example', 'https://x" onclick="alert(1)'])('RED: %s never becomes a link', async link => {
    const { html, text } = await mailOf(draftWith([
      { id: 'x', kind: 'text', heading: '', text: `see [this](${link}) now` }, { ...FULL.article, kind: 'article', image: IMAGE, alt: 'a', title: 'T', description: '', button: 'B', link },
      { id: 'p', kind: 'picture', image: IMAGE, alt: 'a', caption: '', link }, { id: 't', kind: 'trip', title: 'T', tiles: [{ label: 'a', value: 'b' }, { label: 'a', value: 'b' }], button: 'B', link }, { id: 'b', kind: 'button', text: 'B', link },
    ]))
    for (const [, href] of html.matchAll(/<a [^>]*?href="([^"]*)"/g)) expect(href).toMatch(/^(https:\/\/([a-z.]*\.)?fjordanglers\.com|\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\})/)
    expect(html).not.toMatch(/<[^>]*(javascript|data):/i)
    expect(html).not.toMatch(/<[^>]*\sonclick=/i)
    expect(text).not.toMatch(/^B: /m)
  })
})

it('links to our site say which newsletter they came from; links elsewhere stay as they are', async () => {
  const { html, text } = await mailOf(draftWith([FULL.text, FULL.button]))
  const utm = 'utm_source=newsletter&utm_medium=email&utm_campaign=2026-12-23-may'
  expect(html.replaceAll('&amp;', '&')).toContain(`href="https://fjordanglers.com/x?${utm}"`)
  expect(html).toContain('href="https://example.com/y"')
  expect(text).toContain(`ONLY-BUTTON: ${LINK}?${utm}`)
})
