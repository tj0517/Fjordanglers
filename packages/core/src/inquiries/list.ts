/**
 * The Inquiries list of the new panel (FA-A.22): every inquiry with its phase, last message and the
 * AI's one line. SERVER-ONLY and guarded by the caller, like `@fa/db/guides/overview`. It returns only
 * what the screen shows or searches, and throws when anything cannot be read.
 */
import { COUNTED, PAGE, readAll } from '@fa/db/read-all'
import { createServiceClient } from '@fa/db/server'
import { experiencePlacesOf } from './experience-lookup'
import { askAgain, readingSince } from './read-marks'
import { followUpReason, silenceOf, warsawDayOf, type FollowUpReason, type Silence } from './follow-up'
import {
  arrivalOf, authorOf, firstMessageChannel, latestOf, REACHED, tripFacts, type FirstMessageChannel, type MessageAuthor, type MessageChannel, type TripFacts,
} from './screen-facts'
import { canonicalStatus } from './state'
import { missingFor, READY_COLUMNS, type MissingItem } from './client-ready'

/**
 * Where a row stands on the screen: "Do odezwania się dziś" on top (FA-A.25; open ones a person should get
 * back to today, shown only there), the main list, or one of the two collapsed sections.
 */
type InquirySection = 'today' | 'open' | 'postponed' | 'closed'

export interface InquiryListMessage {
  from:    MessageAuthor
  /** `form` and `typed`: the text of the inquiry itself, shown until there is a message. */
  channel: MessageChannel | FirstMessageChannel
  /** One line, cut to SNIPPET characters. */
  text:    string
}

export interface InquiryListItem extends TripFacts {
  id:             string
  name:           string
  email:          string | null
  /** Through canonicalStatus(). */
  phase:          string
  section:        InquirySection
  /** The last message, or the arrival of the inquiry. */
  lastActivityAt: string
  lastMessage:    InquiryListMessage | null
  /** The AI's one line, in Polish. */
  summary:        string | null
  /** What the AI says to do next, in Polish; null until it has written one. */
  nextStep:       string | null
  waitingForUs:   boolean
  /** 'YYYY-MM-DD', only while postponed. */
  postponedUntil: string | null
  /** The client wrote while the inquiry was postponed. */
  clientWrote:    boolean
  /** Something from the client or the guide, or the inquiry itself, that this person has not opened yet. */
  unread:         boolean
  /** When the newest of it reached us. */
  newsAt:         string
  /** Days of silence on each side (FA-A.25); null where there is no counter. */
  silence:        Silence
  /** Why it is in "Do odezwania się dziś"; null when it is not. */
  followUp:       FollowUpReason | null
  /** What a paid client still needs before their guide may see them (FA-A.34); empty for everyone else. */
  missing:        MissingItem[]
  /** The name of the trip page it points at; null when it points at none. */
  tripTitle:      string | null
  /** 'YYYY-MM-DD', the dates the client asked for, each once, in order (the Calendar tab, FA-A.46). */
  requestedDates: string[]
}

const CLOSED = ['paid', 'completed', 'lost', 'cancelled']
const SNIPPET = 240

/**
 * The newest message is picked by the database, one per inquiry, inside the read of the inquiries. So
 * the number of messages never matters: reading `messages` itself would stop at 1000 rows.
 */
const COLUMNS = `
  id, angler_name, angler_email, source, message, ${READY_COLUMNS}, created_at, postponed_until, postponed_client_wrote_at,
  requested_dates, trip_country, party_size, trip_length, brief, trip_id, experience_page_id,
  details:inquiry_trip_details(confirmed_party_size),
  ai:inquiry_ai_summaries(headline, next_step:details->>next_step, trip_location, trip_party_size, trip_days),
  last:messages!messages_inquiry_id_fkey(body, channel, direction, counterpart, occurred_at),
  last_with_client:messages!messages_inquiry_id_fkey(direction, occurred_at),
  last_with_guide:messages!messages_inquiry_id_fkey(direction, occurred_at),
  last_received:messages!messages_inquiry_id_fkey(created_at),
  created:inquiry_events!inquiry_events_inquiry_id_fkey(created_at),
  returned:inquiry_events!inquiry_events_inquiry_id_fkey(occurred_at),
  read:inquiry_read_marks(seen_through)
` as const

function readInquiries(userId: string, signal?: AbortSignal) {
  const db = createServiceClient()
  const newest = (referencedTable: string) => ({ referencedTable, ascending: false })
  const page = (after: string) => db.from('inquiries').select(COLUMNS, COUNTED)
    // An automatic mail ("Inquiry received") is not the last thing said: the client's message stays.
    .in('last.status', REACHED).eq('last.automatic', false)
    .order('occurred_at', newest('last')).order('created_at', newest('last')).order('id', newest('last'))
    .limit(1, { referencedTable: 'last' })
    .in('last_with_client.status', REACHED).eq('last_with_client.counterpart', 'angler').eq('last_with_client.automatic', false)
    .order('occurred_at', newest('last_with_client')).order('created_at', newest('last_with_client')).order('id', newest('last_with_client'))
    .limit(1, { referencedTable: 'last_with_client' })
    .in('last_with_guide.status', REACHED).eq('last_with_guide.counterpart', 'guide').eq('last_with_guide.automatic', false)
    .order('occurred_at', newest('last_with_guide')).order('created_at', newest('last_with_guide')).order('id', newest('last_with_guide'))
    .limit(1, { referencedTable: 'last_with_guide' })
    .in('last_received.status', REACHED).eq('last_received.direction', 'inbound')
    .order('created_at', newest('last_received')).limit(1, { referencedTable: 'last_received' })
    .eq('created.type', 'inquiry.created').order('created_at', newest('created')).limit(1, { referencedTable: 'created' })
    // The morning cron brought it back from Postponed (./postponed-return).
    .eq('returned.type', 'status.changed').eq('returned.from_status', 'postponed').eq('returned.source', 'cron')
    .order('occurred_at', newest('returned')).limit(1, { referencedTable: 'returned' })
    .eq('read.user_id', userId)
    .gt('id', after).order('id').limit(PAGE)
  return readAll(after => signal == null ? page(after) : page(after).abortSignal(signal))
}

function snippet(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > SNIPPET ? `${line.slice(0, SNIPPET).trimEnd()}…` : line
}

function sectionOf(phase: string, followUp: FollowUpReason | null): InquirySection {
  if (phase === 'postponed') return 'postponed'
  if (CLOSED.includes(phase)) return 'closed'
  return followUp != null ? 'today' : 'open'
}

type Row = Awaited<ReturnType<typeof readInquiries>>[number]

function toItem(row: Row, experience: { title: string; country: string } | undefined, since: string, today: string): InquiryListItem {
  const phase = canonicalStatus(row.status)
  const last = row.last.at(0)
  const withClient = row.last_with_client.at(0)
  const silence = silenceOf({ phase, createdAt: row.created_at, lastWithClient: withClient, lastWithGuide: row.last_with_guide.at(0), today })
  const returned = row.returned.at(0)
  const followUp = followUpReason({ phase, silence, returnedToday: returned != null && warsawDayOf(returned.occurred_at) === today })
  const section = sectionOf(phase, followUp)
  const open = section === 'today' || section === 'open'
  const form = snippet(row.message ?? '')

  let lastMessage: InquiryListMessage | null = form === '' ? null : { from: 'client', channel: firstMessageChannel(row.source), text: form }
  if (last != null) {
    lastMessage = {
      from:    authorOf(last),
      channel: last.channel as MessageChannel,
      text:    snippet(last.body),
    }
  }

  const news = latestOf(arrivalOf(row.created_at, row.created.at(0)), row.last_received.at(0)?.created_at)
  const readThrough = latestOf(since, row.read.at(0)?.seen_through)

  return {
    ...tripFacts(row, experience?.country ?? null),
    id:             row.id,
    name:           row.angler_name,
    email:          row.angler_email,
    phase,
    section,
    lastActivityAt: last?.occurred_at ?? row.created_at,
    lastMessage,
    summary:        row.ai?.headline ?? null,
    nextStep:       row.ai?.next_step?.trim() || null,
    waitingForUs:   open && (withClient != null ? withClient.direction === 'inbound' : phase === 'new'),
    postponedUntil: row.postponed_until,
    clientWrote:    row.postponed_client_wrote_at != null,
    unread:         Date.parse(news) > Date.parse(readThrough),
    newsAt:         news,
    silence,
    followUp,
    missing:        missingFor(row),
    tripTitle:      experience?.title ?? null,
    requestedDates: [...new Set(row.requested_dates ?? [])].sort(),
  }
}

const SECTIONS: InquirySection[] = ['today', 'open', 'postponed', 'closed']

/**
 * Section by section. Today: back from Postponed first. Open and today: New first. Postponed: the nearest return first (tj, 2026-12-20). Then, in
 * each of them and in Closed, the latest activity.
 */
function compare(a: InquiryListItem, b: InquiryListItem): number {
  return SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section)
    || Number(b.followUp === 'returned') - Number(a.followUp === 'returned')
    || Number(b.phase === 'new') - Number(a.phase === 'new')
    || (a.postponedUntil ?? '').localeCompare(b.postponedUntil ?? '')
    || Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt)
    || a.id.localeCompare(b.id)
}

/** All inquiries, in the order of the screen, with what this person has not read. `now`: the screen's clock. */
export async function listInquiries(userId: string, now: number = Date.now()): Promise<InquiryListItem[]> {
  const today = warsawDayOf(now)
  const asking = readInquiries(userId)
  const [{ since, firstTime }, read, matched] = await Promise.all([readingSince(userId), asking, experiencePlacesOf(asking)])
  // For a first-timer the list is read after the start, so that nothing arriving in between slips in before it.
  const rows = firstTime ? await readInquiries(userId, askAgain()) : read
  const experiences = firstTime ? await experiencePlacesOf(rows) : matched
  return rows
    .map(row => toItem(row, experiences.get(row.id), since, today))
    .sort(compare)
}
