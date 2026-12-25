'use client'

import { useDeferredValue, useEffect, useState, type MouseEvent } from 'react'
import { ARTICLE_PREVIEW_READY, articleDraftOf, type ArticleDraft } from '@fa/db/shared/blog/preview'
import { readMinutes } from '@fa/db/shared/blog/post'
import { NAVY } from '@/components/site/ui'
import { ArticleContent, ArticleHero } from './article-view'

/** A link opens beside the editor: followed inside the frame, it would replace the preview. */
function openBeside(event: MouseEvent<HTMLElement>) {
  const link = event.target instanceof Element ? event.target.closest('a') : null
  const href = link?.getAttribute('href')
  if (link == null || href == null || href.startsWith('#')) return
  event.preventDefault()
  window.open(link.href, '_blank', 'noopener,noreferrer')
}

/** Draws the article the panel sends, again after every change (`shared/blog/preview.ts`). */
export function ArticlePreview() {
  const [draft, setDraft] = useState<ArticleDraft | null>(null)
  // A beat behind the keys, so that a long article does not hold up the next letter.
  const shown = useDeferredValue(draft)

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      const next = event.source === window.parent ? articleDraftOf(event, window.location.origin) : null
      if (next != null) setDraft(next)
    }
    window.addEventListener('message', listen)
    // Says nothing but "ready", so it may go to whoever frames the page.
    if (window.parent !== window) window.parent.postMessage(ARTICLE_PREVIEW_READY, '*')
    return () => window.removeEventListener('message', listen)
  }, [])

  return (
    <div className="f-body min-h-screen" style={{ background: '#F3EDE4', color: NAVY }}>
      {shown != null && (
        <main data-testid="article-preview" onClickCapture={openBeside} className="mx-auto flex flex-col gap-[72px] px-6 py-8" style={{ maxWidth: 1200 }}>
          <ArticleHero post={{ ...shown, readMinutes: readMinutes(shown.bodyMd) }} />
          <ArticleContent bodyMd={shown.bodyMd} country={shown.country} />
        </main>
      )}
    </div>
  )
}
