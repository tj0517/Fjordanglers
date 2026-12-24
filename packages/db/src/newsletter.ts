/**
 * Newsletter sign-ups (`newsletter_signups`, FA-7.20): asked for on the site, listed in the panel. Only a
 * confirmed address may be written to: from the mail for /2027, at once for the inquiry forms (FA-7.23).
 *
 * SERVER-ONLY: the service-role client. The token in the link is the caller's proof; the database
 * keeps only its hash.
 */
import { createHash, randomBytes } from 'node:crypto'
import { createServiceClient } from './server'
import { NEWSLETTER_LISTS, type NewsletterList } from './shared/newsletter'

const LINK_DAYS = 7
/** Season one is 2026. A deposit is a booking (docs/00-glossary.md). */
const SEASON_ONE_START = '2026-01-01T00:00:00+01:00'
const SEASON_ONE_END = '2027-01-01T00:00:00+01:00'
const TOKEN = /^[A-Za-z0-9_-]{43}$/
const listOf = (list: string): NewsletterList => list === 'season_one_crew' ? 'season_one_crew' : 'news'
const hashOf = (token: string) => createHash('sha256').update(token).digest('hex')

type SignupRequest = { email: string; list: NewsletterList; consentText: string; sourcePath: string }

/**
 * Keeps the request and returns the token for the confirmation link. Asking again replaces the link;
 * an address that is already confirmed stays confirmed, with the consent it was confirmed under.
 */
export async function requestSignup(input: SignupRequest): Promise<string> {
  const db = createServiceClient()
  const email = input.email.trim().toLowerCase()
  const token = randomBytes(32).toString('base64url')
  const link = { token_hash: hashOf(token), token_expires_at: new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString() }

  const renewed = await db.from('newsletter_signups').update(link)
    .eq('email', email).eq('list', input.list).not('confirmed_at', 'is', null).select('id')
  if (renewed.error != null) throw new Error(`newsletter_signups renew failed: ${renewed.error.message}`)
  if (renewed.data.length > 0) return token

  const { error } = await db.from('newsletter_signups').upsert({
    email, list: input.list, consent_text: input.consentText, source_path: input.sourcePath,
    requested_at: new Date().toISOString(), ...link,
  }, { onConflict: 'email,list' })
  if (error != null) throw new Error(`newsletter_signups save failed: ${error.message}`)
  return token
}

/**
 * Signs an address up at once, with no mail to confirm (FA-7.23): for the inquiry forms, where the person
 * leaves their own details and ticks the box. True when this call put the address on the list; an address
 * already on it is left exactly as it is, so false. A request still waiting for its link is settled here,
 * and that link then says the address is on the list.
 */
export async function signUpConfirmed(input: SignupRequest): Promise<boolean> {
  const db = createServiceClient()
  const email = input.email.trim().toLowerCase()
  const now = new Date().toISOString()
  const consent = { consent_text: input.consentText, source_path: input.sourcePath, requested_at: now, confirmed_at: now }

  const waiting = await db.from('newsletter_signups').update(consent)
    .eq('email', email).eq('list', input.list).is('confirmed_at', null).select('id')
  if (waiting.error != null) throw new Error(`newsletter_signups confirm failed: ${waiting.error.message}`)
  if (waiting.data.length > 0) return true

  // The table asks for a token: this one is given to nobody and is already out of date.
  const noLink = { token_hash: hashOf(randomBytes(32).toString('base64url')), token_expires_at: now }
  const { data, error } = await db.from('newsletter_signups')
    .upsert({ email, list: input.list, ...consent, ...noLink }, { onConflict: 'email,list', ignoreDuplicates: true }).select('id')
  if (error != null) throw new Error(`newsletter_signups save failed: ${error.message}`)
  return data.length > 0
}

type SignupState = 'pending' | 'confirmed' | 'invalid'
/**
 * `current`: the link is still in its 7 days, the only time it opens the page while the page is off.
 * `list`: what the link signs up for; null when the link is invalid.
 */
export type SignupLink = { state: SignupState; current: boolean; list: NewsletterList | null }

/** What the link in the mail leads to. An unknown, malformed or old token are all the same: invalid. */
export async function signupStateOf(token: string): Promise<SignupLink> {
  const invalid: SignupLink = { state: 'invalid', current: false, list: null }
  if (!TOKEN.test(token)) return invalid
  const { data, error } = await createServiceClient().from('newsletter_signups')
    .select('confirmed_at, token_expires_at, list').eq('token_hash', hashOf(token)).maybeSingle()
  if (error != null) throw new Error(`newsletter_signups read failed: ${error.message}`)
  if (data == null) return invalid
  const current = new Date(data.token_expires_at).getTime() > Date.now()
  const list = listOf(data.list)
  if (data.confirmed_at != null) return { state: 'confirmed', current, list }
  return current ? { state: 'pending', current, list } : invalid
}

/**
 * Confirms the address behind a link that still works, and returns it. Null when this call confirmed
 * nothing: a link that does not work, or one already used (the first date stays).
 */
export async function confirmSignup(token: string): Promise<string | null> {
  if (!TOKEN.test(token)) return null
  const now = new Date().toISOString()
  const { data, error } = await createServiceClient().from('newsletter_signups')
    .update({ confirmed_at: now }).eq('token_hash', hashOf(token)).is('confirmed_at', null).gt('token_expires_at', now).select('email').maybeSingle()
  if (error != null) throw new Error(`newsletter_signups confirm failed: ${error.message}`)
  return data?.email ?? null
}

/** Back to unconfirmed: the person opted out since, so the old consent does not count any more. */
export async function unconfirmSignup(email: string, list: NewsletterList): Promise<void> {
  const { error } = await createServiceClient().from('newsletter_signups').update({ confirmed_at: null })
    .eq('email', email.trim().toLowerCase()).eq('list', list).not('confirmed_at', 'is', null)
  if (error != null) throw new Error(`newsletter_signups unconfirm failed: ${error.message}`)
}

export type PanelSignup = {
  id: string
  email: string
  list: NewsletterList
  requestedAt: string
  confirmedAt: string | null
  /** Paid a deposit in 2026 under this address: the condition of the season one offer. */
  seasonOneBooking: boolean
}

/** The newest sign-ups first, each with whether its address has a season one booking. */
export async function listSignups(limit = 500): Promise<PanelSignup[]> {
  const db = createServiceClient()
  const { data, error } = await db.from('newsletter_signups').select('id, email, list, requested_at, confirmed_at').order('requested_at', { ascending: false }).limit(limit)
  if (error != null) throw new Error(`newsletter_signups read failed: ${error.message}`)
  if (data.length === 0) return []
  // Addresses in inquiries are stored as typed, so they are compared in lower case here.
  const booked = await db.from('inquiries').select('angler_email').gte('deposit_paid_at', SEASON_ONE_START).lt('deposit_paid_at', SEASON_ONE_END).limit(1000)
  if (booked.error != null) throw new Error(`inquiries read failed: ${booked.error.message}`)
  const paid = new Set(booked.data.map(row => row.angler_email?.trim().toLowerCase()))
  return data.map(row => ({
    id: row.id, email: row.email, list: listOf(row.list),
    requestedAt: row.requested_at, confirmedAt: row.confirmed_at, seasonOneBooking: paid.has(row.email),
  }))
}

const PAGE = 1000
/**
 * Who gets a newsletter: every confirmed address of both lists, once. The count in the panel and the
 * list that is sent to are both this function, so they cannot differ.
 */
export async function newsletterRecipients(): Promise<string[]> {
  const db = createServiceClient()
  const emails = new Set<string>()
  // The API gives at most 1000 rows at a time.
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from('newsletter_signups').select('email')
      .in('list', NEWSLETTER_LISTS).not('confirmed_at', 'is', null).order('id').range(from, from + PAGE - 1)
    if (error != null) throw new Error(`newsletter_signups read failed: ${error.message}`)
    for (const { email } of data) emails.add(email.trim().toLowerCase())
    if (data.length < PAGE) return [...emails].sort()
  }
}

/** Takes an address off every list: the person unsubscribed. We keep the data only while someone is on a list. */
export async function removeSignups(email: string): Promise<void> {
  const { error } = await createServiceClient().from('newsletter_signups').delete().eq('email', email.trim().toLowerCase())
  if (error != null) throw new Error(`newsletter_signups delete failed: ${error.message}`)
}
