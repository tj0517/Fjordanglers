import { notFound } from 'next/navigation'
import { getTestimonialForAdmin } from '@fa/db/testimonials'
import { ReviewForm } from '@/components/reviews/review-form'
import { PageBody, PageHeader } from '@/components/ui/page'
import { publicSiteUrl } from '@/lib/cms/public-site'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async ({ params }: { params: Promise<{ id: string }> }) => {
  const review = await getTestimonialForAdmin((await params).id)
  if (review == null) notFound()
  const title = `Review by ${review.authorName}`
  return (
    <>
      <PageHeader crumbs={[['Reviews', '/reviews'], [title]]} label="Reviews" title={title} />
      <PageBody>
        <ReviewForm
          key={review.id} id={review.id} site={publicSiteUrl()}
          initial={{
            source: review.source, link: review.sourceUrl ?? '', text: review.quote, name: review.authorName, country: review.authorCountry ?? '',
            rating: review.rating == null ? '' : String(review.rating), trip: review.tripCountry ?? '', client: review.client, photo: review.photoUrl,
            agreed: review.consentConfirmedAt != null, shown: review.isActive,
          }}
        />
      </PageBody>
    </>
  )
})
