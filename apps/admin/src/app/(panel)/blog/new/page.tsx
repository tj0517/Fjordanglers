import { listGuideOptionsForBlog } from '@fa/db/blog-admin'
import { PostEditor } from '@/components/blog/post-editor'
import { publicSiteUrl } from '@/lib/cms/public-site'
import { staffPage } from '@/lib/panel-page'

const EMPTY = { title: '', slug: '', seo_title: '', description: '', body_md: '', image_url: null, image_alt: '', category: 'Planning', country: null, guide_id: null }

export default staffPage(async () => (
  <PostEditor id={null} initial={EMPTY} initialStatus="draft" publishedAt={null} today={new Date().toISOString()} guides={await listGuideOptionsForBlog()} site={publicSiteUrl()} />
))
