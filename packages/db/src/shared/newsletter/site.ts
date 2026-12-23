/**
 * What the panel asks the site for (FA-7.22): the site owns the mail, the pictures and the Resend key.
 * `actorId` is the signed-in panel person; the site checks that account's role again on every call.
 * A test goes to that account's own address, so no request carries an address.
 */
import { z } from 'zod'
import { newsletterDraftSchema } from './content'
import { IMAGE_USES, UPLOAD_PATH } from './images'

export const NEWSLETTER_SITE_PATH = '/api/panel-newsletter'

const actorId = z.uuid()
const id = z.uuid()
export const newsletterRequestSchema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('preview'), actorId, id, draft: newsletterDraftSchema }),
  z.strictObject({ op: z.literal('image'), actorId, path: z.string().regex(UPLOAD_PATH), use: z.enum(IMAGE_USES) }),
  z.strictObject({ op: z.literal('post'), actorId, slug: z.string().min(1).max(200) }),
  z.strictObject({ op: z.literal('test'), actorId, id }),
  z.strictObject({ op: z.literal('schedule'), actorId, id, at: z.iso.datetime() }),
  z.strictObject({ op: z.literal('send'), actorId, id }),
])
export type NewsletterRequest = z.infer<typeof newsletterRequestSchema>

const image = z.strictObject({ path: z.string().max(100), bytes: z.number().int().positive() })
const refused = z.strictObject({ ok: z.literal(false), message: z.string().max(500) })

export const previewAnswerSchema = z.union([z.strictObject({ ok: z.literal(true), html: z.string().max(1_000_000), hash: z.string().length(64) }), refused])
export const imageAnswerSchema = z.union([z.strictObject({ ok: z.literal(true), image }), refused])
export const postAnswerSchema = z.union([z.strictObject({ ok: z.literal(true), photo: image, picture: image }), refused])
export const testAnswerSchema = z.union([z.strictObject({ ok: z.literal(true), hash: z.string().length(64), version: z.string().max(64) }), refused])
export const doneAnswerSchema = z.union([z.strictObject({ ok: z.literal(true) }), refused])
/** What the site answers; each `op` has its own schema above. */
export type NewsletterAnswer = z.infer<
  typeof previewAnswerSchema | typeof imageAnswerSchema | typeof postAnswerSchema | typeof testAnswerSchema | typeof doneAnswerSchema>
