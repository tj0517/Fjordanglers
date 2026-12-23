'use client'

import { LOCATION_FIELDS, type LocationFieldKey } from '@fa/db/shared/locations/fields'
import { addLocationValue, decideLocationValue } from '@/actions/locations'
import { FactRow } from '@/components/guides/field-row'
import type { FieldView } from '@/lib/guide-view'
import { LOCATION_FIELD_LABELS } from '@/lib/location-text'

interface Props { locationId: string; field: FieldView<LocationFieldKey>; inherited: { text: string; from: string } | null }

/** One field of a location. A place without a value of its own shows its country's in grey. */
export function LocationFieldRow({ locationId, field, inherited }: Props) {
  const { key } = field
  return (
    <FactRow
      field={field} label={LOCATION_FIELD_LABELS[key]} type={LOCATION_FIELDS[key]} inherited={inherited}
      onAdd={text => addLocationValue({ locationId, key, text })}
      onDecide={(valueId, decision) => decideLocationValue({ locationId, key, valueId, decision })}
    />
  )
}
