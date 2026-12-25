/**
 * The rules of a client review (FA-1.68), for both panels (FA-A.39) — pure: no I/O, no React, safe to
 * import from a form and from the shared write (`testimonials-write.ts`) alike.
 *
 * Two rules live in the database, so that no caller can skip them: a Trustpilot review has its link on
 * trustpilot.com, and nothing is shown without the client's consent.
 */
import { z } from 'zod'
import { ANGLER_COUNTRIES } from './angler-countries'
import { isWaitingUpload } from './content-photos'
import { COUNTRIES } from './countries'

export const QUOTE_MAX = 1000
export const AUTHOR_NAME_MAX = 80
/** Where a client may live; "Somewhere else" is no country to show. */
export const CLIENT_COUNTRIES = ANGLER_COUNTRIES.filter(c => c.code !== 'ZZ')

const CONSTRAINT_MESSAGES: Record<string, string> = {
  testimonials_active_needs_consent:
    'A review cannot be shown without the client’s consent. Tick the consent box first.',
  testimonials_trustpilot_needs_url:
    'A Trustpilot review needs its link on trustpilot.com (https://…trustpilot.com/…).',
  testimonials_source_url_https:       'The link must start with https://.',
  testimonials_quote_not_blank:        'The review cannot be blank.',
  testimonials_quote_length:           `The review is too long — ${QUOTE_MAX} characters at most.`,
  testimonials_author_name_not_blank:  'Name cannot be blank.',
  testimonials_author_name_length:     `Name is too long — ${AUTHOR_NAME_MAX} characters at most.`,
  testimonials_author_country_check:   'Unknown client country.',
  testimonials_trip_country_check:     'Unknown trip country.',
  testimonials_rating_check:           'Rating must be 1–5.',
  testimonials_photo_layout_check:     'Unknown photo layout.',
  testimonials_source_check:           'Unknown source.',
  testimonials_consent_note_length:    'Consent note is too long — 1000 characters at most.',
  testimonials_inquiry_id_fkey:        'This client is not here any more. Choose another one, or save without a client.',
}

/** Constraint name → a sentence for the form; null for an error it does not know. */
export function testimonialConstraintMessage(dbMessage: string): string | null {
  for (const [constraint, human] of Object.entries(CONSTRAINT_MESSAGES)) {
    if (dbMessage.includes(constraint)) return human
  }
  return null
}

/**
 * Photos are accepted only from our own bucket, folder `testimonials/` (tj D2 a, 2026-10-24): on prod
 * that prefix is https, and nobody can paste someone else's image. The URL is compared in its
 * normalised form, so `testimonials/../x.jpg` does not pass, nor does a file nobody has opened yet.
 */
export function isTestimonialPhotoUrl(value: string, supabaseUrl: string): boolean {
  const prefix = new URL('/storage/v1/object/public/guide-photos/testimonials/', supabaseUrl).href
  try {
    const href = new URL(value).href
    return href === value && href.startsWith(prefix) && href.length > prefix.length && !isWaitingUpload(href)
  } catch {
    return false
  }
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

export const TestimonialPayloadSchema = z.object({
  quote:          z.string().trim()
                    .min(1, 'The review cannot be blank')
                    .max(QUOTE_MAX, `The review is too long — ${QUOTE_MAX} characters at most`),
  author_name:    z.string().trim()
                    .min(1, 'Name cannot be blank')
                    .max(AUTHOR_NAME_MAX, `Name is too long — ${AUTHOR_NAME_MAX} characters at most`),
  author_country: z.string()
                    .refine(c => CLIENT_COUNTRIES.some(a => a.code === c), 'Unknown client country')
                    .nullable(),
  trip_country:   z.string()
                    .refine(c => (COUNTRIES as readonly string[]).includes(c), 'Unknown trip country')
                    .nullable(),
  rating:         z.number().int().min(1, 'Rating must be 1–5').max(5, 'Rating must be 1–5').nullable(),
  /** Checked by the write, which knows the storage's address. */
  photo_url:      z.string().nullable(),
  /** The old panel's choice (FA-1.71). Left out: worked out from the photo, and kept while the photo stays. */
  photo_layout:   z.enum(['horizontal', 'vertical']).optional(),
  source:         z.enum(['trustpilot', 'direct']),
  source_url:     z.string().trim()
                    .refine(isHttpsUrl, 'The link must be a full https:// address')
                    .nullable(),
  /** The person ticked "the client agreed" — sets or keeps consent_confirmed_at. */
  consent_confirmed: z.boolean(),
  /** Only the old panel has it. Left out: stays as it is. An empty string is stored as NULL. */
  consent_note:   z.string().trim().max(1000, 'Consent note is too long — 1000 characters at most')
                    .transform(v => (v === '' ? null : v)).nullable().optional(),
  is_active:      z.boolean(),
  /** The client's inquiry; only the new panel sets it. Left out: stays as it is. */
  inquiry_id:     z.uuid('Unknown client').nullable().optional(),
})

export type TestimonialPayload = z.input<typeof TestimonialPayloadSchema>
