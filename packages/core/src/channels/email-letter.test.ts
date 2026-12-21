import { describe, expect, it } from 'vitest'
import { letterText, stripSignOff, textToHtml } from './email-letter'

describe('textToHtml — a personal reply as a mail', () => {
  it('ends with the signature footer: the sygnet, the name once, the role and the link', () => {
    const html = textToHtml('Hi Anna,\n\nThe river is in great shape.\n\nBest,\nTymon')
    expect(html).toContain('/brand/sygnet.png')
    expect(html.match(/Tymon/g)).toHaveLength(1)
    expect(html).toContain('Co-founder, FjordAnglers')
    expect(html).toContain('<a href="https://www.fjordanglers.com"')
    expect(html).toContain('font-size:16px;line-height:26px;color:#1F3347')
    expect(html).not.toMatch(/display:\s*(flex|grid)/)
  })

  it('escapes HTML so a message body cannot inject markup', () => {
    const html = textToHtml('<script>alert(1)</script> & "x"')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('&amp; &quot;x&quot;')
  })

  it('keeps line breaks and paragraphs, normalises CRLF', () => {
    const html = textToHtml('Hi Anna,\r\nline two\n\nSee you soon')
    expect(html).toContain('<p style="margin:0 0 16px 0">Hi Anna,<br>line two</p>')
    expect(html).toContain('<p style="margin:0 0 16px 0">See you soon</p>')
  })

  it('links URLs without swallowing trailing punctuation or quotes', () => {
    const html = textToHtml('See "https://fjordanglers.com/offers/abc?x=1&y=2". Thanks')
    expect(html).toContain('<a href="https://fjordanglers.com/offers/abc?x=1&amp;y=2" style="color:#0A2E4D">https://fjordanglers.com/offers/abc?x=1&amp;y=2</a>&quot;. Thanks')
  })

  it('loads the footer image from the given address in a preview', () => {
    expect(textToHtml('Hi', { assetBase: 'http://localhost:3000' })).toContain('src="http://localhost:3000/brand/sygnet.png"')
  })
})

describe('stripSignOff — only a sign-off at the very end gives way to the footer', () => {
  it.each([
    ['Hi,\n\nSee you there.\n\nBest, Tymon, FjordAnglers', 'Hi,\n\nSee you there.\n\nBest,'],
    ['Hi,\n\nSee you there.\n\nBest,\nTymon\nFjordAnglers', 'Hi,\n\nSee you there.\n\nBest,'],
    ['Hi,\n\nSee you there.\n\nBest,\nTymon, FjordAnglers\n\n', 'Hi,\n\nSee you there.\n\nBest,'],
    ['Hi,\n\nSee you there.\n\nFjordAnglers', 'Hi,\n\nSee you there.'],
    ['See you there.\n\nKind regards,\nTymon from FjordAnglers', 'See you there.\n\nKind regards,'],
    ['See you there.\n\nTymon\nFjord Anglers', 'See you there.'],
    ['See you there.\nBest, Tymon', 'See you there.\nBest,'],
  ])('%j', (typed, sent) => {
    expect(stripSignOff(typed)).toBe(sent)
  })

  it('leaves a letter without a sign-off as it is', () => {
    const body = 'Hi Anna,\n\nThe guide confirmed the dates.\n\nTalk soon'
    expect(stripSignOff(body)).toBe(body)
  })

  it('keeps the name anywhere but the end', () => {
    const body = 'Hi,\n\nTymon will call you tomorrow.\nFjordAnglers works with local guides only.\n\nSee you there.'
    expect(stripSignOff(body)).toBe(body)
    expect(textToHtml(body)).toContain('Tymon will call you tomorrow.')
  })

  it('does not take a sentence that merely ends with the name', () => {
    const body = 'Hi,\n\nAsk for me at the lodge, they know me as Tymon'
    expect(stripSignOff(body)).toBe(body)
    expect(stripSignOff('I spoke with the owner of the lodge yesterday about you, Tymon')).toBe('I spoke with the owner of the lodge yesterday about you, Tymon')
  })

  it('never leaves an empty letter', () => {
    expect(stripSignOff('Tymon')).toBe('Tymon')
    expect(stripSignOff('Tymon\nFjordAnglers')).toBe('Tymon\nFjordAnglers')
  })
})

describe('letterText — the plain-text part gets the same treatment', () => {
  it('"Best, Tymon, FjordAnglers" ends as "Best," plus the footer', () => {
    expect(letterText('See you there.\n\nBest, Tymon, FjordAnglers'))
      .toBe('See you there.\n\nBest,\nTymon\nCo-founder, FjordAnglers\nfjordanglers.com')
  })

  it('a letter without a closing gets the footer after an empty line, and lists attached files', () => {
    expect(letterText('See you there.', { attachmentNames: ['offer.pdf', 'map.jpg'] }))
      .toBe('See you there.\n\nTymon\nCo-founder, FjordAnglers\nfjordanglers.com\n\nAttached: offer.pdf, map.jpg')
  })
})
