/**
 * /article-draft/preview — the frame of the new panel's blog editor (FA-A.39). It holds nothing of its own:
 * the panel sends it the article being written, and it draws it as the public page would, without the
 * site's menu, footer or the sections under an article. `next.config.ts` lets only the panel frame it.
 */
import type { Metadata } from 'next'
import { ArticlePreview } from '@/components/blog/article-preview'

export const metadata: Metadata = { title: 'Preview', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default function ArticlePreviewPage() {
  return <ArticlePreview />
}
