import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { listGuideNames } from '@fa/db/guides/names'
import { readLocationCard } from '@fa/db/locations/read'
import { LOCATION_FIELDS, LOCATION_FIELD_KEYS, type LocationFieldGroup, type LocationFieldKey } from '@fa/db/shared/locations/fields'
import { LocationIdSchema } from '@fa/db/shared/locations/screen-input'
import { SourcePanel } from '@/components/guides/source'
import { ClientPrices } from '@/components/locations/client-prices'
import { ExtractLocationButton } from '@/components/locations/extract-button'
import { LocationFieldRow } from '@/components/locations/field-row'
import { GuidesPicker } from '@/components/locations/guides-picker'
import { HideButton } from '@/components/locations/hide-button'
import { SECTION_TITLE } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { EmptyState } from '@/components/ui/states'
import { ROWS } from '@/components/ui/table'
import { shortDayText, valueText } from '@/lib/guide-text'
import { fieldView } from '@/lib/guide-view'
import { LOCATION_GROUP_LABELS } from '@/lib/location-text'
import { staffPage } from '@/lib/panel-page'

/** A run reads up to 600 messages, a few requests at a time. */
export const maxDuration = 300

export default staffPage(async ({ params }: { params: Promise<{ id: string }> }) => {
  const id = LocationIdSchema.safeParse((await params).id)
  if (!id.success) notFound()
  const [card, allGuides] = await Promise.all([readLocationCard(id.data), listGuideNames()])
  if (card == null) notFound()

  const { country, lastRun } = card
  const inherited = (key: LocationFieldKey) => {
    const value = card.inherited[key]
    return value == null || country == null ? null : { text: valueText(LOCATION_FIELDS[key], value.value), from: country.name }
  }
  const empty = card.guides.length === 0 && Object.keys(card.inherited).length === 0
    && LOCATION_FIELD_KEYS.every(key => card.fields[key].confirmed == null && card.fields[key].proposed.length === 0)
  const group = (name: LocationFieldGroup) => (
    <Section label={LOCATION_GROUP_LABELS[name]}>
      {LOCATION_FIELD_KEYS.filter(key => LOCATION_FIELDS[key].group === name).map(key => (
        <LocationFieldRow key={key} locationId={card.id} field={fieldView(key, card.fields[key], card)} inherited={inherited(key)} />
      ))}
    </Section>
  )

  return (
    <SourcePanel card={{ locationId: card.id }}>
      <PageHeader
        crumbs={[['Guides', '/guides'], ['Locations', '/guides/locations'], [card.name]]} label="Location"
        title={<span className="break-words">{country == null ? card.name : `${card.name} · ${country.name}`}</span>}
        sub={lastRun == null ? 'Never run' : `Last run ${shortDayText(lastRun.finishedAt ?? lastRun.startedAt)}`}
        actions={<>
          <HideButton locationId={card.id} name={card.name} places={card.places} />
          <ExtractLocationButton locationId={card.id} />
        </>}
      />
      <PageBody>
        {empty && <EmptyState title="No data yet." />}
        <Section label="Guides"><GuidesPicker locationId={card.id} guides={card.guides.map(({ id: guideId, name }) => ({ id: guideId, name }))} all={allGuides} /></Section>
        {group('where')}
        {group('when')}
        {group('what')}
        <Section label="Price"><ClientPrices prices={card.prices} /></Section>
        {group('licence')}
        {group('notes')}
      </PageBody>
    </SourcePanel>
  )
})

/** One part of the card, laid out like the parts of the guide card. */
function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="flex flex-col gap-2.5 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:items-start lg:gap-6">
      <h2 className={`${SECTION_TITLE} lg:pt-3`}>{label}</h2>
      <div className={ROWS}>{children}</div>
    </section>
  )
}
