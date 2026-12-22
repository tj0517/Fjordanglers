import Link from 'next/link'
import { notFound } from 'next/navigation'
import { readIndexView } from '@fa/core/archive/indexing'
import { calendarStatusByGuide, readGuideAccountSummary } from '@fa/db/guides/app-access'
import { listGuideFiles, listGuidePhotos } from '@fa/db/guides/files'
import { readGuideCard } from '@fa/db/guides/overview'
import { GUIDE_FIELDS, type FieldGroup } from '@fa/db/shared/guides/fields'
import { GuideIdSchema } from '@fa/db/shared/guides/screen-input'
import { IndexStatus } from '@/components/archive/index-status'
import { AppSection } from '@/components/guides/app-section'
import { Areas } from '@/components/guides/areas'
import { ExtractButton } from '@/components/guides/extract-button'
import { FieldRow } from '@/components/guides/field-row'
import { FilesSection, ProofRow } from '@/components/guides/files-section'
import { PhotosSection } from '@/components/guides/photos-section'
import { PriceList } from '@/components/guides/price-list'
import { SourcePanel } from '@/components/guides/source'
import { CARD } from '@/components/guides/ui'
import { GROUP_LABELS, momentText } from '@/lib/guide-text'
import { archiveDeps } from '@/lib/core-deps'
import { cardView } from '@/lib/guide-view'
import { staffPage } from '@/lib/panel-page'

/** A run reads every group of fields, a few at a time (FA-A.15). */
export const maxDuration = 300

export default staffPage(async ({ params }: { params: Promise<{ id: string }> }) => {
  const id = GuideIdSchema.safeParse((await params).id)
  if (!id.success) notFound()
  const [card, index, account, calendars, storedFiles, storedPhotos] = await Promise.all([
    readGuideCard(id.data), readIndexView(archiveDeps.embedder.model, id.data),
    readGuideAccountSummary(id.data), calendarStatusByGuide([id.data]), listGuideFiles(id.data), listGuidePhotos(id.data),
  ])
  if (card == null || index == null || account == null) notFound()
  const { fields, prices, areas, country, empty, lastRun } = cardView(card)
  // The card sends the browser only what it shows: no uploader ids, no account ids.
  const files = storedFiles.map(({ id: fileId, name, size, path }) => ({ id: fileId, name, size, path }))
  const photos = storedPhotos.map(({ id: photoId, url }) => ({ id: photoId, url }))
  const proof = card.fields.agreement_proof.confirmed
  const proofPath = typeof proof?.value === 'string' ? proof.value : null
  const proofDecided = proof == null ? null
    : [card.people[proof.decidedBy ?? ''], proof.decidedAt == null ? null : momentText(proof.decidedAt)].filter(Boolean).join(', ')

  return (
    <SourcePanel guideId={card.id}>
      <div className="max-w-5xl px-4 py-6 lg:px-8 lg:py-8">
        <Link href="/guides" className="text-sm f-body text-foreground/45 hover:text-foreground">← Guides</Link>
        <h1 className="mt-1 text-foreground text-3xl font-bold f-display break-words">{card.name}</h1>
        <p className="mt-1"><Link href={`/guides/${card.id}/profile`} className="text-sm f-body text-foreground underline">Public profile</Link></p>
        <IndexStatus view={index} className="mt-3" />
        <ExtractButton guideId={card.id} lastRun={lastRun} />
        {empty && <p className="mt-4 text-sm f-body text-foreground/45">No data yet. Waiting for the conversation import.</p>}

        {(Object.keys(GROUP_LABELS) as FieldGroup[]).map(group => (
          <section key={group} aria-label={GROUP_LABELS[group]}>
            <h2 className="mt-8 mb-2 text-foreground text-lg font-bold f-display">{GROUP_LABELS[group]}</h2>
            <div className={`divide-y divide-primary/8 ${CARD}`}>
              {fields.filter(f => GUIDE_FIELDS[f.key].group === group).map(f => <FieldRow key={f.key} guideId={card.id} field={f} />)}
              {group === 'agreement' && <ProofRow guideId={card.id} files={files} proofPath={proofPath} decided={proofDecided} />}
            </div>
          </section>
        ))}
        <Areas guideId={card.id} areas={areas} entries={prices} country={country} />
        <PriceList guideId={card.id} entries={prices} areas={areas.map(({ id, name }) => ({ id, name }))} />
        <AppSection guideId={card.id} account={account} calendar={calendars.get(card.id) ?? null} />
        <FilesSection guideId={card.id} files={files} proofPath={proofPath} />
        <PhotosSection guideId={card.id} photos={photos} />
      </div>
    </SourcePanel>
  )
})
