import type { ReactNode } from 'react'
import { formatPostDate, type BlogPostSummary } from '@fa/db/shared/blog/post'
import { extractSections } from '@/lib/blog/article-markdown'
import { CREAM, MUTED, NAVY } from '@/components/site/ui'
import { ArticleBody } from './article-body'
import { BlogImage } from './article-blocks'
import { PostPills } from './article-card'
import { TableOfContents } from './table-of-contents'

/**
 * The article itself: its head, its contents list and its text (FA-A.39). The public page and the preview
 * of the new panel both draw it with these, so a change of the article's look reaches both.
 */

type Hero = Pick<BlogPostSummary, 'title' | 'description' | 'imageAlt' | 'category' | 'country' | 'publishedAt' | 'readMinutes'> & {
  /** Null only in the preview, before a photo is added. */
  imageUrl: string | null
}

export function ArticleHero({ post, children }: { post: Hero; children?: ReactNode }) {
  return (
    <section data-block="article-hero" className="flex flex-col gap-7">
      {children}
      <div className="flex flex-wrap items-center gap-x-14 gap-y-9">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-5">
          <span className="flex flex-wrap gap-1.5"><PostPills post={post} tone="cream" /></span>
          <h1
            className="f-display"
            style={{ margin: 0, fontWeight: 700, fontSize: 'clamp(36px, 4.6vw, 56px)', lineHeight: 1.05, letterSpacing: '-.02em', color: NAVY }}
          >
            {post.title}
          </h1>
          <p className="f-body m-0 text-[19px]" style={{ lineHeight: 1.55, color: MUTED }}>{post.description}</p>
          <p className="f-body m-0 flex flex-wrap items-center gap-x-[14px] gap-y-1.5 text-[14.5px]" style={{ color: MUTED }}>
            <span style={{ fontWeight: 600, color: NAVY }}>FjordAnglers</span>
            <span>{formatPostDate(post.publishedAt)}</span>
            <span>{post.readMinutes} min read</span>
          </p>
        </div>
        <div className="relative min-w-0 flex-[1_1_420px] overflow-hidden" style={{ borderRadius: 20, aspectRatio: '5 / 4', ...(post.imageUrl == null ? { background: CREAM } : {}) }}>
          {post.imageUrl != null && <BlogImage src={post.imageUrl} alt={post.imageAlt} priority fetchPriority="high" sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" />}
        </div>
      </div>
    </section>
  )
}

/** The contents list beside the text. `children` stand under the text, in its column. */
export function ArticleContent({ bodyMd, country, children }: { bodyMd: string; country: string | null; children?: ReactNode }) {
  const sections = extractSections(bodyMd)
  return (
    <div className="flex flex-col gap-10 lg:flex-row lg:gap-[72px]">
      {sections.length > 0 && <TableOfContents sections={sections} />}
      <article className="flex min-w-0 max-w-[760px] flex-[1_1_0] flex-col gap-6">
        <ArticleBody markdown={bodyMd} country={country} />
        {children}
      </article>
    </div>
  )
}
