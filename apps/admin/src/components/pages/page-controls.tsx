import Link from 'next/link'
import { getPublishProblems } from '@fa/db/hub-page-admin'
import { getPageLocationChoice, type AdminLandingPage } from '@fa/db/landing-admin'
import { getExperienceCmsAdmin } from '@fa/db/landing-experience'
import { OfferVersionSwitch } from '@fa/ui/cms/offer-version-switch'
import { CARD } from '@/components/ui/controls'
import { LocationField } from './location-field'
import { DeletePage, PublishControl } from './publication'

/** In the page's header: its location, what visitors see, and deleting it while they do not. */
export async function PageControls({ page }: { page: AdminLandingPage }) {
  const [location, offer, problems] = await Promise.all([
    getPageLocationChoice(page),
    page.experienceId != null ? getExperienceCmsAdmin(page.experienceId) : null,
    getPublishProblems(page),
  ])
  const { redirectsTo } = page
  const ofOffer = page.kind === 'experience'
  return (
    <div className={`mb-10 grid gap-8 p-5 sm:grid-cols-2 ${CARD}`} data-testid="page-controls">
      <LocationField key={location.current} pageId={page.id} current={location.current} used={location.used} />
      {page.kind === 'page' && <PublishControl pageId={page.id} visible={page.visible} problems={problems} />}
      {ofOffer && redirectsTo == null && offer != null && <OfferVersionSwitch experienceId={offer.offer.id} visible={page.visible} problems={offer.problems} />}
      {page.kind === 'page' && offer != null && <p className="text-sm f-body text-foreground/55">Linked experience: {offer.offer.name}</p>}
      {redirectsTo != null && (
        <p className="text-sm f-body text-foreground" data-testid="redirect-note">
          This address now redirects to <Link href={`/pages/${redirectsTo.id}`} className="underline">{redirectsTo.path}</Link>.
        </p>
      )}
      {page.kind !== 'hub' && !page.visible && <DeletePage pageId={page.id} title={page.h1} offerVersion={ofOffer} redirects={redirectsTo != null} />}
    </div>
  )
}
