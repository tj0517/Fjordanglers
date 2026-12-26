/**
 * The article preview of the new panel (FA-A.39) — pure. The panel shows a page of the site in a frame and
 * sends it the text being written; the page draws it with the site's own components. Two messages:
 * the page says it is ready, the panel answers with the article, then again after every change.
 *
 * The page draws whatever it is sent, so it listens to the panel only, and checks the shape.
 */
import { z } from 'zod'
import { PANEL_URL } from '../site'

export const ARTICLE_PREVIEW_PATH = '/article-draft/preview'
export const ARTICLE_PREVIEW_READY = 'fa-article-preview-ready'
const ARTICLE_DRAFT = 'fa-article-draft'

const draftSchema = z.object({
  title:       z.string().max(1_000),
  description: z.string().max(5_000),
  bodyMd:      z.string().max(500_000),
  imageUrl:    z.string().max(2_000).nullable(),
  imageAlt:    z.string().max(5_000),
  category:    z.string().max(1_000),
  country:     z.string().max(200).nullable(),
  publishedAt: z.iso.datetime({ offset: true }),
})
export type ArticleDraft = z.infer<typeof draftSchema>

const messageSchema = z.object({ type: z.literal(ARTICLE_DRAFT), draft: draftSchema })
export const articleDraftMessage = (draft: ArticleDraft): z.infer<typeof messageSchema> => ({ type: ARTICLE_DRAFT, draft })

const isLocal = (origin: string) => {
  try {
    return ['localhost', '127.0.0.1'].includes(new URL(origin).hostname)
  } catch {
    return false
  }
}

/** The panel's own address; on a developer's computer, where both run there, any local one. */
const isPanelOrigin = (origin: string, siteOrigin: string): boolean =>
  origin === PANEL_URL || (isLocal(siteOrigin) && isLocal(origin))

/** The article in a message, or null when the message is not from the panel or not an article. */
export function articleDraftOf(event: { origin: string; data: unknown }, siteOrigin: string): ArticleDraft | null {
  if (!isPanelOrigin(event.origin, siteOrigin)) return null
  const parsed = messageSchema.safeParse(event.data)
  return parsed.success ? parsed.data.draft : null
}
