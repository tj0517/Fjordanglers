import { notFound } from 'next/navigation'
import { getBlogPostForAdmin, listGuideOptionsForBlog } from '@fa/db/blog-admin'
import { PostEditor } from '@/components/blog/post-editor'
import { publicSiteUrl } from '@/lib/cms/public-site'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async ({ params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params
  const [post, guides] = await Promise.all([getBlogPostForAdmin(id), listGuideOptionsForBlog()])
  if (post == null) notFound()
  const { title, slug, body_md, image_url, category, country, guide_id } = post
  return (
    <PostEditor
      key={post.id} id={post.id} initialStatus={post.status === 'published' ? 'published' : 'draft'}
      publishedAt={post.published_at == null ? null : new Date(post.published_at).toISOString()} today={new Date().toISOString()} guides={guides} site={publicSiteUrl()}
      initial={{ title, slug, body_md, image_url, category, country, guide_id, seo_title: post.seo_title ?? '', description: post.description ?? '', image_alt: post.image_alt ?? '' }}
    />
  )
})
