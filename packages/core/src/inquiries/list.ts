/**
 * The Inquiries list of the new panel (FA-A.22): every inquiry with its phase, last message and the
 * AI's one line. SERVER-ONLY and guarded by the caller, like `@fa/db/guides/overview`. It returns only
 * what the screen shows or searches, and throws when anything cannot be read.
 */
import { PAGE, readAll } from '@fa/db/read-all'
import { createServiceClient } from '@fa/db/server'
import { matchExperiences } from './experience-lookup'
import { knownTrip } from './funnel-facts'
import { canonicalStatus } from './state'
import { TRIP_LENGTH_OPTIONS } from './trip-length'

/** Where a row stands on the screen: the main list, or one of the two collapsed sections. */
type InquirySection = 'open' | 'postponed' | 'closed'

export interface InquiryListMessage {
  from:    'client' | 'us' | 'us-to-guide' | 'guide'
  /** `form`: the text of the inquiry form, shown until there is a message. */
  channel: 'email' | 'whatsapp' | 'instagram' | 'form'
  /** One line, cut to SNIPPET characters. */
  text:    string
}

export interface InquiryListItem {
  id:             string
  name:           string
  email:          string
  /** Through canonicalStatus(). */
  phase:          string
  section:        InquirySection
  country:        string | null
  partySize:      number | null
  /** "3 days", "4–7 days". */
  tripLength:     string | null
  /** The last message, or the arrival of the inquiry. */
  lastActivityAt: string
  lastMessage:    InquiryListMessage | null
  /** The AI's one line, in Polish. */
  summary:        string | null
  waitingForUs:   boolean
  /** 'YYYY-MM-DD', only while postponed. */
  postponedUntil: string | null
  /** The client wrote while the inquiry was postponed. */
  clientWrote:    boolean
}

/** The rest is a draft, still queued or failed: it never reached anyone. */
const REACHED = ['sent', 'delivered', 'read', 'received']
const CLOSED = ['paid', 'completed', 'lost', 'cancelled']
const SNIPPET = 240

/**
 * The newest message is picked by the database, one per inquiry, inside the read of the inquiries. So
 * the number of messages never matters: reading `messages` itself would stop at 1000 rows.
 */
const COLUMNS = `
  id, angler_name, angler_email, status, message, created_at, postponed_until, postponed_client_wrote_at,
  trip_country, party_size, trip_length, brief, trip_id, experience_page_id,
  details:inquiry_trip_details(confirmed_party_size),
  ai:inquiry_ai_summaries(headline, trip_location, trip_party_size, trip_days),
  last:messages!messages_inquiry_id_fkey(body, channel, direction, counterpart, occurred_at),
  last_with_client:messages!messages_inquiry_id_fkey(direction)
` as const

function readInquiries() {
  const db = createServiceClient()
  const newest = (referencedTable: string) => ({ referencedTable, ascending: false })
  return readAll(after => db.from('inquiries').select(COLUMNS)
    // An automatic mail ("Inquiry received") is not the last thing said: the client's message stays.
    .in('last.status', REACHED).eq('last.automatic', false)
    .order('occurred_at', newest('last')).order('created_at', newest('last')).order('id', newest('last'))
    .limit(1, { referencedTable: 'last' })
    .in('last_with_client.status', REACHED).eq('last_with_client.counterpart', 'angler').eq('last_with_client.automatic', false)
    .order('occurred_at', newest('last_with_client')).order('created_at', newest('last_with_client')).order('id', newest('last_with_client'))
    .limit(1, { referencedTable: 'last_with_client' })
    .gt('id', after).order('id').limit(PAGE))
}

function readExperienceCountries() {
  const db = createServiceClient()
  return readAll(after => db.from('experience_pages').select('id, trip_id, country, created_at')
    .gt('id', after).order('id').limit(PAGE))
}

function snippet(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > SNIPPET ? `${line.slice(0, SNIPPET).trimEnd()}…` : line
}

function authorOf({ direction, counterpart }: { direction: string; counterpart: string }): InquiryListMessage['from'] {
  if (counterpart === 'guide') return direction === 'outbound' ? 'us-to-guide' : 'guide'
  return direction === 'outbound' ? 'us' : 'client'
}

function tripLengthText(days: number | null, bucket: string | null): string | null {
  if (days != null) return days === 1 ? '1 day' : `${days} days`
  return TRIP_LENGTH_OPTIONS.find(o => o.value === bucket)?.label ?? null
}

function sectionOf(phase: string): InquirySection {
  if (phase === 'postponed') return 'postponed'
  return CLOSED.includes(phase) ? 'closed' : 'open'
}

type Row = Awaited<ReturnType<typeof readInquiries>>[number]

function toItem(row: Row, experienceCountry: string | null): InquiryListItem {
  const phase = canonicalStatus(row.status)
  const section = sectionOf(phase)
  const trip = knownTrip(row, row.details?.confirmed_party_size ?? null, row.ai)
  const last = row.last.at(0)
  const withClient = row.last_with_client.at(0)
  const form = snippet(row.message ?? '')

  let lastMessage: InquiryListMessage | null = form === '' ? null : { from: 'client', channel: 'form', text: form }
  if (last != null) {
    lastMessage = {
      from:    authorOf(last),
      channel: last.channel as 'email' | 'whatsapp' | 'instagram',
      text:    snippet(last.body),
    }
  }

  return {
    id:             row.id,
    name:           row.angler_name,
    email:          row.angler_email,
    phase,
    section,
    country:        trip.country?.trim() || experienceCountry,
    partySize:      trip.partySize,
    tripLength:     tripLengthText(trip.days, trip.length),
    lastActivityAt: last?.occurred_at ?? row.created_at,
    lastMessage,
    summary:        row.ai?.headline ?? null,
    waitingForUs:   section === 'open' && (withClient != null ? withClient.direction === 'inbound' : phase === 'new'),
    postponedUntil: row.postponed_until,
    clientWrote:    row.postponed_client_wrote_at != null,
  }
}

const SECTIONS: InquirySection[] = ['open', 'postponed', 'closed']

/**
 * Section by section. Open: New first. Postponed: the nearest return first (tj, 2026-12-20). Then, in
 * each of them and in Closed, the latest activity.
 */
function compare(a: InquiryListItem, b: InquiryListItem): number {
  return SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section)
    || Number(b.phase === 'new') - Number(a.phase === 'new')
    || (a.postponedUntil ?? '').localeCompare(b.postponedUntil ?? '')
    || Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt)
    || a.id.localeCompare(b.id)
}

/** All inquiries, in the order of the screen. */
export async function listInquiries(): Promise<InquiryListItem[]> {
  const [rows, pages] = await Promise.all([readInquiries(), readExperienceCountries()])
  const experiences = matchExperiences(rows, pages.sort((a, b) => a.created_at.localeCompare(b.created_at)))
  return rows
    .map(row => toItem(row, experiences.get(row.id)?.country ?? null))
    .sort(compare)
}
