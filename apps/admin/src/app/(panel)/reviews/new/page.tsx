import { ReviewForm, type ReviewFields } from '@/components/reviews/review-form'
import { PageBody, PageHeader } from '@/components/ui/page'
import { publicSiteUrl } from '@/lib/cms/public-site'
import { staffPage } from '@/lib/panel-page'

const EMPTY: ReviewFields = { source: 'trustpilot', link: '', text: '', name: '', country: '', rating: '', trip: '', client: null, photo: null, agreed: false, shown: false }

export default staffPage(() => (
  <>
    <PageHeader crumbs={[['Reviews', '/reviews'], ['New review']]} label="Reviews" title="New review" />
    <PageBody><ReviewForm id={null} initial={EMPTY} site={publicSiteUrl()} /></PageBody>
  </>
))
