'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ARTICLE_PREVIEW_PATH, ARTICLE_PREVIEW_READY, articleDraftMessage, type ArticleDraft } from '@fa/db/shared/blog/preview'

const LATE_MS = 20_000
const never = () => () => {}

/** The article as the public site draws it: a page of the site in a frame, sent the text after every change. */
export function ArticleFrame({ site, draft }: { site: string; draft: ArticleDraft }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(0)
  const [late, setLate] = useState(false)
  // Only in the browser: a frame already in the server's HTML could say "ready" before anyone listens.
  const inBrowser = useSyncExternalStore(never, () => true, () => false)

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.origin === site && event.source === frame.current?.contentWindow && event.data === ARTICLE_PREVIEW_READY) setReady(count => count + 1)
    }
    window.addEventListener('message', listen)
    const timer = setTimeout(() => setLate(true), LATE_MS)
    return () => { window.removeEventListener('message', listen); clearTimeout(timer) }
  }, [site])

  useEffect(() => {
    if (ready > 0) frame.current?.contentWindow?.postMessage(articleDraftMessage(draft), site)
  }, [ready, draft, site])

  return (
    <>
      {ready === 0 && late && <p role="status" className="mb-2 text-[12.5px] text-danger">The preview is not answering. You can still write and save.</p>}
      <div className="h-[calc(100dvh-14rem)] overflow-hidden rounded-card border border-line bg-surface lg:h-[calc(100dvh-7rem)]">
        {inBrowser && (
          <iframe
            ref={frame} title="Article preview" src={`${site}${ARTICLE_PREVIEW_PATH}`} className="size-full"
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          />
        )}
      </div>
    </>
  )
}
