import { Link } from '@/components/ui/link'
import { Plus } from 'lucide-react'
import { anglerCountryName } from '@fa/db/shared/angler-countries'
import { listTestimonialsForAdmin } from '@fa/db/testimonials'
import { ReviewList } from '@/components/reviews/review-list'
import { buttonClass } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { EmptyState } from '@/components/ui/states'
import { staffPage } from '@/lib/panel-page'

/** Client reviews (FA-A.39). */
export default staffPage(async () => {
  const reviews = await listTestimonialsForAdmin()
  return (
    <>
      <PageHeader
        crumbs={[['Reviews']]} label="FjordAnglers Admin" title="Reviews"
        sub="A page shows one review: the first one from the top for its country, otherwise the first one without a country."
        actions={<Link href="/reviews/new" className={buttonClass('accent')}><Plus size={15} aria-hidden />New review</Link>}
      />
      <PageBody>
        {reviews.length === 0 ? <EmptyState title="No reviews yet." /> : (
          <ReviewList items={reviews.map(({ id, quote, authorName, authorCountry, rating, tripCountry, source, client, isActive }) => ({
            id, text: quote, client: client?.name ?? null, shown: isActive,
            meta: [
              authorName, authorCountry == null ? null : anglerCountryName(authorCountry), rating == null ? null : `${rating}/5`,
              tripCountry == null ? 'Any page' : `Trip: ${tripCountry}`, source === 'trustpilot' ? 'Trustpilot' : 'Sent to us directly',
            ].filter(Boolean).join(' · '),
          }))} />
        )}
      </PageBody>
    </>
  )
})
