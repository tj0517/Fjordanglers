import Link from 'next/link'
import { notFound } from 'next/navigation'
import { readIndexView } from '@fa/core/archive/indexing'
import { readGuideCard } from '@fa/db/guides/overview'
import { GUIDE_FIELDS, type FieldGroup } from '@fa/db/shared/guides/fields'
import { GuideIdSchema } from '@fa/db/shared/guides/screen-input'
import { IndexStatus } from '@/components/archive/index-status'
import { Areas } from '@/components/guides/areas'
import { ExtractButton } from '@/components/guides/extract-button'
import { FieldRow } from '@/components/guides/field-row'
import { PriceList } from '@/components/guides/price-list'
import { SourcePanel } from '@/components/guides/source'
import { CARD } from '@/components/guides/ui'
import { GROUP_LABELS } from '@/lib/guide-text'
import { archiveDeps } from '@/lib/core-deps'
import { cardView } from '@/lib/guide-view'
import { staffPage } from '@/lib/panel-page'

/** A run reads every group of fields, a few at a time (FA-A.15). */
export const maxDuration = 300

export default staffPage(async ({ params }: { params: Promise<{ id: string }> }) => {
  const id = GuideIdSchema.safeParse((await params).id)
  const [card, index] = id.success
    ? await Promise.all([readGuideCard(id.data), readIndexView(archiveDeps.embedder.model, id.data)])
    : [null, null]
  if (card == null || index == null) notFound()
  const { fields, prices, areas, country, empty, lastRun } = cardView(card)

  return (
    <SourcePanel guideId={card.id}>
      <div className="max-w-5xl px-4 py-6 lg:px-8 lg:py-8">
        <Link href="/guides" className="text-sm f-body text-foreground/45 hover:text-foreground">← Guides</Link>
        <h1 className="mt-1 text-foreground text-3xl font-bold f-display break-words">{card.name}</h1>
        <IndexStatus view={index} className="mt-3" />
        <ExtractButton guideId={card.id} lastRun={lastRun} />
        {empty && <p className="mt-4 text-sm f-body text-foreground/45">No data yet. Waiting for the conversation import.</p>}

        {(Object.keys(GROUP_LABELS) as FieldGroup[]).map(group => (
          <section key={group} aria-label={GROUP_LABELS[group]}>
            <h2 className="mt-8 mb-2 text-foreground text-lg font-bold f-display">{GROUP_LABELS[group]}</h2>
            <div className={`divide-y divide-primary/8 ${CARD}`}>
              {fields.filter(f => GUIDE_FIELDS[f.key].group === group).map(f => <FieldRow key={f.key} guideId={card.id} field={f} />)}
            </div>
          </section>
        ))}
        <Areas guideId={card.id} areas={areas} entries={prices} country={country} />
        <PriceList guideId={card.id} entries={prices} areas={areas.map(({ id, name }) => ({ id, name }))} />
      </div>
    </SourcePanel>
  )
})
