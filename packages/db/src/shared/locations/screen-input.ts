/** What the Locations screens may send to the server (FA-A.17) — the shape only; the values are checked after it. */
import { z } from 'zod'
import { COUNTRIES } from '../countries'
import { LOCATION_FIELD_KEYS } from './fields'

const id = z.uuid()
const text = z.string().max(10_000)

export const LocationIdSchema = id

export const AddLocationInput = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('country'), name: z.enum(COUNTRIES) }),
  z.strictObject({ kind: z.literal('place'), countryId: id, name: text }),
])

/** `places`: the places the person was told are hidden with the country. */
export const HideLocationInput = z.strictObject({ locationId: id, places: z.array(id).max(500) })

/** `guides`: the whole list, first choice first; `expected`: the list the person started from. */
export const SetLocationGuidesInput = z.strictObject({ locationId: id, guides: z.array(id).max(100), expected: z.array(id).max(100) })

export const AddLocationFieldInput = z.strictObject({ locationId: id, key: z.enum(LOCATION_FIELD_KEYS), text })

export const DecideLocationFieldInput = z.strictObject({
  locationId: id, key: z.enum(LOCATION_FIELD_KEYS), valueId: id,
  decision: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('confirm') }),
    z.object({ kind: z.literal('correct'), text }),
    z.object({ kind: z.literal('reject') }),
    z.object({ kind: z.literal('withdraw') }),
  ]),
})

/** A run that reads the guides' conversations for this one location. */
export const ExtractLocationInput = z.strictObject({ locationId: id })

/** The conversation behind a quoted message, opened from the card. */
export const LocationSourceInput = z.strictObject({ locationId: id, messageId: id })
