import { Link } from '@/components/ui/link'
import { getPublishProblems } from '@fa/db/hub-page-admin'
import type { AdminLandingPage } from '@fa/db/landing-admin'
import { getExperienceCmsAdmin } from '@fa/db/landing-experience'
import { OfferVersionSwitch } from '@fa/ui/cms/offer-version-switch'
import { CARD } from '@/components/ui/controls'
import { PageAddress } from './page-address'
import { DeletePage, PublishControl } from './publication'

/** In the page's header: what visitors see, and deleting it while they do not. A country's own page has neither. */
export async function PageControls({ page }: { page: AdminLandingPage }) {
  const [offer, problems] = await Promise.all([
    page.experienceId != null ? getExperienceCmsAdmin(page.experienceId) : null,
    getPublishProblems(page),
  ])
  if (page.kind === 'hub') return null
  const { redirectsTo } = page
  const ofOffer = page.kind === 'experience'
  return (
    <div className={`mb-10 grid gap-6 p-4 sm:grid-cols-2 lg:p-5 ${CARD}`} data-testid="page-controls">
      {page.kind === 'page' && <PublishControl pageId={page.id} visible={page.visible} problems={problems} />}
      {page.kind === 'page' && page.slug != null && <PageAddress key={page.slug} pageId={page.id} hubSlug={page.hubSlug} slug={page.slug} locked={page.oncePublic} />}
      {ofOffer && redirectsTo == null && offer != null && <OfferVersionSwitch experienceId={offer.offer.id} visible={page.visible} problems={offer.problems} />}
      {page.kind === 'page' && offer != null && <p className="text-[13.5px] text-muted">Linked experience: {offer.offer.name}</p>}
      {redirectsTo != null && (
        <p className="text-[13.5px] text-primary" data-testid="redirect-note">
          This address now redirects to <Link href={`/pages/${redirectsTo.id}`} className="underline">{redirectsTo.path}</Link>.
        </p>
      )}
      {!page.visible && <DeletePage pageId={page.id} title={page.h1} offerVersion={ofOffer} redirects={redirectsTo != null} />}
    </div>
  )
}
