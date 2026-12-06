/**
 * `rich_text` — the first, technical section type (FA-7.01): optional eyebrow, H2 and subtitle over
 * a Markdown body. The Iceland section types come in FA-7.04+.
 *
 * The body is Markdown without raw HTML (tj, 2026-12-06): react-markdown builds React elements —
 * no dangerouslySetInnerHTML — `skipHtml` drops any HTML typed into it, and react-markdown's default
 * URL filter drops `javascript:` and other unsafe link targets. Images are not allowed in a body:
 * every photo on these pages is a `{ path, alt, focus }` entry with its own admin field.
 */
import ReactMarkdown, { type Components } from 'react-markdown'
import { z } from 'zod'

export const richTextSchema = z.object({
  eyebrow: z.string().nullable(),
  heading: z.string().nullable(),
  subtitle: z.string().nullable(),
  // Empty fields arrive as null (nonEmpty): a rich_text section without a body has nothing to show.
  body: z.string().min(1),
  photos: z.array(z.unknown()).max(0, 'rich_text takes no photos'),
  items: z.array(z.unknown()).max(0, 'rich_text takes no items'),
})

export type RichTextData = z.output<typeof richTextSchema>

const markdown: Components = {
  p: ({ children }) => <p className="f-body text-[17px] leading-relaxed">{children}</p>,
  a: ({ href, children }) => (
    <a href={href} className="font-semibold underline underline-offset-2">{children}</a>
  ),
  ul: ({ children }) => <ul className="f-body list-disc space-y-1 pl-6 text-[17px]">{children}</ul>,
  ol: ({ children }) => <ol className="f-body list-decimal space-y-1 pl-6 text-[17px]">{children}</ol>,
}

export function RichTextSection({ data }: { data: RichTextData }) {
  return (
    <div className="mx-auto flex w-full flex-col gap-4" style={{ maxWidth: 760 }}>
      {data.eyebrow != null && (
        <p className="f-body text-[12px] font-bold uppercase tracking-[0.12em] opacity-80">{data.eyebrow}</p>
      )}
      {data.heading != null && <h2 className="f-display text-[32px] leading-tight">{data.heading}</h2>}
      {data.subtitle != null && <p className="f-body text-[19px] opacity-85">{data.subtitle}</p>}
      <div className="flex flex-col gap-4">
        <ReactMarkdown components={markdown} skipHtml disallowedElements={['img']} unwrapDisallowed>
          {data.body}
        </ReactMarkdown>
      </div>
    </div>
  )
}
