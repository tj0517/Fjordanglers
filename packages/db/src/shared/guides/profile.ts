/**
 * A guide's public profile as the panels' forms send it (FA-A.33; the profile screen itself: ./trips.ts): what a value must look like, and the
 * reasons a write is refused. Client-safe. The address rules are in ./slug.ts.
 */
import { z } from 'zod'
import { COUNTRIES } from '../countries'

const optionalText = (max: number, label: string) =>
  z.string().trim().max(max, `${label} is too long (at most ${max} characters).`).nullable().transform(v => (v === '' ? null : v))

/** A link shown to visitors: https, on one of the network's own hosts. Typed without "https://" it gets it. */
const profileLink = (network: string, hosts: readonly string[]) =>
  z.string().trim().max(300, 'This link is too long.').nullable().transform((value, ctx) => {
    if (value == null || value === '') return null
    const text = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
    const url = URL.canParse(text) ? new URL(text) : null
    if (url?.protocol === 'https:' && hosts.includes(url.hostname.replace(/^(www|m)\./, '')) && url.pathname !== '/') return url.href
    ctx.addIssue({ code: 'custom', message: `Paste the full link to the ${network} profile.` })
    return z.NEVER
  })

const picked = z.array(z.string().trim().min(1).max(80)).max(40).transform(list => [...new Set(list)])
/** One of the guide's own photos; the server checks that it is. */
const photo = z.string().max(1_000).nullable()

export const GuideProfileSchema = z.strictObject({
  full_name:        z.string().trim().min(1, 'Enter the name.').max(120, 'The name is too long (at most 120 characters).'),
  country:          z.enum(COUNTRIES, 'Choose a country.'),
  city:             optionalText(80, 'The base'),
  bio:              optionalText(6_000, 'The text'),
  languages:        picked,
  fish_expertise:   picked,
  years_experience: z.number('Enter a whole number of years.').int('Enter a whole number of years.').min(0, 'Enter 0 or more.').max(80, 'Enter at most 80 years.').nullable(),
  avatar_url:       photo,
  cover_url:        photo,
  landscape_url:    photo,
  instagram_url:    profileLink('Instagram', ['instagram.com']),
  youtube_url:      profileLink('YouTube', ['youtube.com', 'youtu.be']),
})

/** The public columns of `guides` that a profile form writes. */
export type GuideProfile = Omit<z.output<typeof GuideProfileSchema>, 'country'> & { country: string }

/** The address as typed; '' = none yet. */
const slug = z.string().trim().max(200).transform(v => (v === '' ? null : v))

export const NewGuideInput = z.strictObject({ profile: GuideProfileSchema, slug })
export const ShowGuideInput = z.strictObject({ guideId: z.uuid() })
/** `seenPages`: the pages the person was told about before confirming. */
export const HideGuideInput = z.strictObject({ guideId: z.uuid(), seenPages: z.array(z.uuid()).max(500) })

/** Why a write was refused; nothing was written. Each panel says it in its own words. */
export type GuideRefusal =
  | 'not_found'
  /** Someone changed the guide's status between the read and the write. */
  | 'changed'
  | 'slug_missing' | 'slug_invalid' | 'slug_taken'
  /** The guide is active, so the address is public. */
  | 'slug_locked'
  /** `active` needs an address. */
  | 'no_slug'
  /** A photo that is not one of this guide's. */
  | 'photo'
  /** The attached trips were not stored; the photos and the description were. */
  | 'trips'
  | 'failed'

/** What a profile must have before it is shown. */
export type MissingForSite = 'address' | 'country'

export function missingForSite(guide: { slug: string | null; country: string }): MissingForSite[] {
  return [
    ...((guide.slug?.trim() ?? '') === '' ? ['address' as const] : []),
    ...(guide.country.trim() === '' ? ['country' as const] : []),
  ]
}

/** A visible page that shows a guide. */
export interface PageWithGuide { id: string; path: string; title: string }
