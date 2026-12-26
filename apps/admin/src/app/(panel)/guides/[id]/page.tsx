import { Link } from '@/components/ui/link'
import { notFound } from 'next/navigation'
import { readIndexView } from '@fa/core/archive/indexing'
import { readTripIncidents } from '@fa/core/inquiries/incidents'
import { calendarStatusByGuide, readGuideAccountSummary } from '@fa/db/guides/app-access'
import { listGuideFiles, listGuidePhotos } from '@fa/db/guides/files'
import { readGuideCard } from '@fa/db/guides/overview'
import { readLocationsOfGuide } from '@fa/db/locations/read'
import { createServiceClient } from '@fa/db/server'
import { GUIDE_FIELDS, type FieldGroup } from '@fa/db/shared/guides/fields'
import { GuideIdSchema } from '@fa/db/shared/guides/screen-input'
import { IndexStatus } from '@/components/archive/index-status'
import { AppSection } from '@/components/guides/app-section'
import { Areas } from '@/components/guides/areas'
import { ExtractButton } from '@/components/guides/extract-button'
import { FieldRow } from '@/components/guides/field-row'
import { GuideLocations } from '@/components/guides/guide-locations'
import { FilesSection, ProofRow } from '@/components/guides/files-section'
import { PhotosSection } from '@/components/guides/photos-section'
import { PriceList } from '@/components/guides/price-list'
import { SourcePanel } from '@/components/guides/source'
import { ProblemStory } from '@/components/inquiries/problem-story'
import { buttonClass, SECTION_TITLE } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { EmptyState } from '@/components/ui/states'
import { ROW, ROWS } from '@/components/ui/table'
import { pickTab, Tabs } from '@/components/ui/tabs'
import { GROUP_LABELS, momentText } from '@/lib/guide-text'
import { archiveDeps } from '@/lib/core-deps'
import { cardView } from '@/lib/guide-view'
import { staffPage } from '@/lib/panel-page'

/** A run reads every group of fields, a few at a time (FA-A.15). */
export const maxDuration = 300

const TAB_KEYS = ['details', 'prices', 'areas', 'files', 'photos'] as const

interface Props {
  params:        Promise<{ id: string }>
  searchParams?: Promise<{ tab?: string | string[] }>
}

export default staffPage(async ({ params, searchParams }: Props) => {
  const id = GuideIdSchema.safeParse((await params).id)
  if (!id.success) notFound()
  const tab = pickTab((await searchParams)?.tab, TAB_KEYS)
  // Each tab reads only what it draws; the card and the counter are the head of every tab.
  const [card, index, account, calendars, storedFiles, storedPhotos, locations, problems] = await Promise.all([
    readGuideCard(id.data), readIndexView(archiveDeps.embedder.model, id.data),
    tab === 'files' ? readGuideAccountSummary(id.data) : null,
    tab === 'files' ? calendarStatusByGuide([id.data]) : null,
    tab === 'files' || tab === 'details' ? listGuideFiles(id.data) : [],
    tab === 'photos' ? listGuidePhotos(id.data) : [],
    tab === 'details' ? readLocationsOfGuide(id.data) : [],
    tab === 'details' ? readTripIncidents(createServiceClient(), { guideId: id.data }) : [],
  ])
  if (card == null || index == null || (tab === 'files' && account == null)) notFound()
  const { fields, prices, areas, country, empty, lastRun } = cardView(card)
  // The card sends the browser only what it shows: no uploader ids, no account ids.
  const files = storedFiles.map(({ id: fileId, name, size, path, createdAt }) => ({ id: fileId, name, size, path, added: momentText(createdAt) }))
  const photos = storedPhotos.map(({ id: photoId, url }) => ({ id: photoId, url }))
  const proof = card.fields.agreement_proof.confirmed
  const proofPath = typeof proof?.value === 'string' ? proof.value : null
  const proofDecided = proof == null ? null
    : [card.people[proof.decidedBy ?? ''], proof.decidedAt == null ? null : momentText(proof.decidedAt)].filter(Boolean).join(', ')
  // How many values wait for a person, on the tab where they are decided.
  const waitingFields = fields.reduce((sum, f) => sum + f.proposed.length, 0)
  const waitingPrices = prices.filter(p => p.decided == null).length

  return (
    <SourcePanel card={{ guideId: card.id }}>
      <PageHeader
        crumbs={[['Guides', '/guides'], [card.name]]} label="Guide"
        title={<span className="break-words">{card.name}</span>}
        sub={
          <div className="flex flex-wrap gap-x-1.5 [&_p]:text-[13.5px] [&_p]:text-muted">
            <IndexStatus view={index} />
            <span>· {lastRun == null ? 'Never run' : `Last run ${lastRun}`}</span>
          </div>
        }
        actions={<>
          <Link href={`/guides/${card.id}/profile`} className={buttonClass('plain')}>Public profile</Link>
          <ExtractButton guideId={card.id} />
        </>}
        tabs={
          <Tabs
            path={`/guides/${card.id}`} active={tab}
            items={[
              { key: 'details', label: 'Details', count: waitingFields || null },
              { key: 'prices', label: 'Prices', count: waitingPrices || null },
              { key: 'areas', label: 'Areas' },
              { key: 'files', label: 'App & files' },
              { key: 'photos', label: 'Photos' },
            ]}
          />
        }
      />
      <PageBody>
        {tab === 'details' && (
          <>
            {empty && <EmptyState title="No data yet. Waiting for the conversation import." />}
            {(Object.keys(GROUP_LABELS) as FieldGroup[]).map(group => (
              <section key={group} aria-label={GROUP_LABELS[group]} className="flex flex-col gap-2.5 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:items-start lg:gap-6">
                <h2 className={`${SECTION_TITLE} lg:pt-3`}>{GROUP_LABELS[group]}</h2>
                <div className={ROWS}>
                  {fields.filter(f => GUIDE_FIELDS[f.key].group === group).map(f => <FieldRow key={f.key} guideId={card.id} field={f} />)}
                  {group === 'cooperation' && <GuideLocations locations={locations} />}
                  {group === 'agreement' && <ProofRow guideId={card.id} files={files} proofPath={proofPath} decided={proofDecided} />}
                </div>
              </section>
            ))}
            {problems.length > 0 && (
              <section aria-label="Problems on trips" className="flex flex-col gap-2.5 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:items-start lg:gap-6">
                <h2 className={`${SECTION_TITLE} lg:pt-3`}>Problems on trips</h2>
                <ul className={ROWS}>
                  {problems.map(problem => (
                    <li key={problem.id} data-problem={problem.resolved == null ? 'open' : 'resolved'} className={ROW}>
                      <Link href={`/inquiries/${problem.inquiryId}?tab=offer`} className="font-semibold underline-offset-2 hover:underline">{problem.client}</Link>
                      <div><ProblemStory incident={problem} now={Date.now()} /></div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
        {tab === 'prices' && <PriceList guideId={card.id} entries={prices} areas={areas.map(({ id: areaId, name }) => ({ id: areaId, name }))} />}
        {tab === 'areas' && <Areas guideId={card.id} areas={areas} entries={prices} country={country} />}
        {tab === 'files' && account != null && (
          <>
            <AppSection guideId={card.id} account={account} calendar={calendars?.get(card.id) ?? null} />
            <FilesSection guideId={card.id} files={files} proofPath={proofPath} />
          </>
        )}
        {tab === 'photos' && <PhotosSection guideId={card.id} photos={photos} />}
      </PageBody>
    </SourcePanel>
  )
})
