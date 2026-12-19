import { getPageLocationChoice } from '@fa/db/landing-admin'
import { getExperienceCmsAdmin } from '@fa/db/landing-experience'
import type { LandingPage } from '@fa/db/shared/landing/page'
import { OfferVersionSwitch } from '@fa/ui/cms/offer-version-switch'
import { CARD } from '@/components/guides/ui'
import { LocationField } from './location-field'

/** In the page's header: its location, and for an offer's page which version is on the site. */
export async function PageControls({ page }: { page: LandingPage }) {
  const [location, offer] = await Promise.all([
    getPageLocationChoice(page),
    page.kind === 'experience' && page.experienceId != null ? getExperienceCmsAdmin(page.experienceId) : null,
  ])
  return (
    <div className={`mb-10 grid gap-8 p-5 sm:grid-cols-2 ${CARD}`} data-testid="page-controls">
      <LocationField key={location.current} pageId={page.id} current={location.current} used={location.used} />
      {offer != null && <OfferVersionSwitch experienceId={offer.offer.id} visible={page.visible} problems={offer.problems} />}
    </div>
  )
}
