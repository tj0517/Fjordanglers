/**
 * `blog_cards` (FA-7.07) — "From the journal": the cards of the blog posts picked in the panel, in
 * the panel's order, drawn with the Journal's own card (photo with category and country, title,
 * description, date · read time — every field the post's own). Only published posts resolve (the
 * data layer reads `status = 'published'`); a card whose post does not resolve is not drawn, and with
 * none left the section is not drawn at all — no orphaned heading.
 */
import { ArticleCard } from '@/components/blog/article-card'
import type { BlogCardsData } from '@fa/db/shared/landing/section-types'
import { SectionHead, type SectionContext } from './shared'

export function renderBlogCards(data: BlogCardsData, ctx: SectionContext) {
  const posts = data.items.flatMap(item => {
    const post = ctx.refs.posts?.[item.post_id.toLowerCase()]
    return post == null ? [] : [post]
  })
  if (posts.length === 0) return null
  return {
    node: (
      <div className="flex flex-col gap-7">
        <SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />
        <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3" data-testid="blog-cards">
          {posts.map(post => <ArticleCard key={post.slug} post={post} />)}
        </div>
      </div>
    ),
  }
}
