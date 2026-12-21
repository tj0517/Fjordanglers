/** What the Guides screen may send to the server (FA-A.11, areas FA-A.12) — the shape only; the values are checked after it. */
import { z } from 'zod'
import { GUIDE_CARD_KEYS } from './fields'

const id = z.uuid()
const day = z.iso.date().nullable()
const text = z.string().max(10_000)

const answer = z.object({
  replace: z.array(id).max(50).optional(),
  redate:  z.array(z.object({ id, validFrom: day, validTo: day })).max(50).optional(),
}).optional()

const form = z.object({
  name:      text,
  areaId:    z.union([z.literal(''), id]),
  currency:  text,
  days:      text.optional(),
  validFrom: z.union([z.literal(''), z.iso.date()]),
  validTo:   z.union([z.literal(''), z.iso.date()]),
  prices:    z.array(z.object({ anglers: text, price: text })).max(99),
})

export const GuideIdSchema = id

export const AddFieldInput = z.object({ guideId: id, key: z.enum(GUIDE_CARD_KEYS), text })

export const DecideFieldInput = z.object({
  guideId: id, key: z.enum(GUIDE_CARD_KEYS), valueId: id,
  decision: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('confirm') }),
    z.object({ kind: z.literal('correct'), text }),
    z.object({ kind: z.literal('reject') }),
    z.object({ kind: z.literal('withdraw') }),
  ]),
})

export const AddPriceInput = z.object({ guideId: id, form, answer })

export const DecidePriceInput = z.object({
  guideId: id, entryId: id,
  decision: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('confirm'), answer }),
    z.object({ kind: z.literal('correct'), form, answer }),
    z.object({ kind: z.literal('reject') }),
    z.object({ kind: z.literal('withdraw') }),
  ]),
})

// The shape is read by `readAreaShape`, which says what is wrong with it.
const version = z.number().int().min(1)

export const AddAreaInput = z.object({ guideId: id, name: text, shape: z.unknown() })

export const RenameAreaInput = z.object({ guideId: id, areaId: id, version, name: text })

export const ReshapeAreaInput = z.object({ guideId: id, areaId: id, version, shape: z.unknown() })

export const DeleteAreaInput = z.object({
  guideId: id, areaId: id, version,
  pinned: z.array(id).max(500),
  choice: z.enum(['all_areas', 'history']).nullable(),
  answer,
})

/** A run that reads the guide's conversations (FA-A.15). */
export const ExtractFactsInput = z.strictObject({ guideId: id })

/** The conversation behind a quoted message, opened from the card (FA-A.15). */
export const SourceConversationInput = z.strictObject({ guideId: id, messageId: id })

// ─── Guide management (FA-A.16) ──────────────────────────────────────────────
/** A file the browser is about to send: its name and size as the picker gave them. */
export const PrepareUploadInput = z.strictObject({ guideId: id, name: z.string().min(1).max(300), size: z.number().int() })
export const FinishUploadInput = z.strictObject({ guideId: id, path: z.string().min(1).max(400) })
export const GuideFileInput = z.strictObject({ guideId: id, fileId: id })
export const GuidePhotoInput = z.strictObject({ guideId: id, photoId: id })
export const InviteInput = z.strictObject({ guideId: id, email: z.string().max(320) })
export const GuideOnlyInput = z.strictObject({ guideId: id })
