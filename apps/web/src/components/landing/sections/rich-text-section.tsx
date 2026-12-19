/**
 * `rich_text` — the first, technical section type (FA-7.01): optional eyebrow, H2 and subtitle over
 * a Markdown body. FA-7.04: the heading block is the one every section type uses (`SectionHead`), and the
 * text keeps the reading width of the page column.
 *
 * The body is Markdown without raw HTML (tj, 2026-12-06): react-markdown builds React elements —
 * no dangerouslySetInnerHTML — `skipHtml` drops any HTML typed into it, and react-markdown's default
 * URL filter drops `javascript:` and other unsafe link targets. Images are not allowed in a body:
 * every photo on these pages is a `{ path, alt, focus }` entry with its own admin field — design pass
 * 10 gives the section a photo list, drawn as the gallery row under the text.
 */
import ReactMarkdown, { type Components } from 'react-markdown'
import type { RichTextData } from '@fa/db/shared/landing/section-types'
import { GalleryStrip } from '../gallery'
import { SectionHead, galleryPhotos, type SectionContext } from './shared'

const markdown: Components = {
  p: ({ children }) => <p className="f-body text-[17px] leading-relaxed">{children}</p>,
  a: ({ href, children }) => (
    <a href={href} className="font-semibold underline underline-offset-2">{children}</a>
  ),
  ul: ({ children }) => <ul className="f-body list-disc space-y-1 pl-6 text-[17px]">{children}</ul>,
  ol: ({ children }) => <ol className="f-body list-decimal space-y-1 pl-6 text-[17px]">{children}</ol>,
}

export function RichTextSection({ data, ctx }: { data: RichTextData; ctx: SectionContext }) {
  // Design pass 10: the section's photos as the site's gallery row under the text (none = no row).
  const photos = galleryPhotos(ctx, data.photos)
  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex w-full flex-col gap-4" style={{ maxWidth: 760 }}>
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} />
        <div className="flex flex-col gap-4">
          <ReactMarkdown components={markdown} skipHtml disallowedElements={['img']} unwrapDisallowed>
            {data.body}
          </ReactMarkdown>
        </div>
      </div>
      {photos.length > 0 && <GalleryStrip photos={photos} name={data.heading ?? 'Photos'} />}
    </div>
  )
}
