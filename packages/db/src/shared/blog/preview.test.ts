import { describe, expect, it } from 'vitest'
import { PANEL_URL, SITE_URL } from '../site'
import { articleDraftMessage, articleDraftOf, type ArticleDraft } from './preview'

const draft: ArticleDraft = {
  title: 'T', description: 'D', bodyMd: 'B', imageUrl: null, imageAlt: '', category: 'Guide', country: null, publishedAt: '2026-12-25T00:00:00.000Z',
}
const data = articleDraftMessage(draft)

describe('articleDraftOf — whose message the preview draws', () => {
  it('draws what the panel sends', () => {
    expect(articleDraftOf({ origin: PANEL_URL, data }, SITE_URL)).toEqual(draft)
    expect(articleDraftOf({ origin: 'http://localhost:3430', data }, 'http://localhost:3431')).toEqual(draft)
  })

  it.each(['https://evil.example', 'https://admin.fjordanglers.com.evil.example', 'http://admin.fjordanglers.com', 'http://localhost:3430', SITE_URL, 'null', ''])(
    'RED: ignores %s on the live site', origin => {
      expect(articleDraftOf({ origin, data }, SITE_URL)).toBeNull()
    })

  it.each([null, 'text', {}, { type: 'fa-article-draft' }, { type: 'other', draft }, { type: 'fa-article-draft', draft: { ...draft, bodyMd: 1 } }])(
    'RED: ignores a message that is not an article (%#)', bad => {
      expect(articleDraftOf({ origin: PANEL_URL, data: bad }, SITE_URL)).toBeNull()
    })
})
