/**
 * A conversation read from screenshots, and whose it is (FA-A.37). Everything here is a proposal until a
 * person clicks "Add to conversation": only addConversation() and addEmail() write, each with its events
 * in one database transaction (migration 20261225120000). The AI never gets a list of our clients: they
 * are looked up here, from what it read.
 *
 * SERVER-ONLY and guarded by the caller. Nothing here logs a text, a name or a contact.
 */
import type { DbClient } from '@fa/db/db-client'
import { COUNTED, PAGE, readAll } from '@fa/db/read-all'
import { instagramName, type ConfirmedMessage, type ScreenChannel, type ScreenConversation, type ScreenMessage } from '@fa/db/shared/conversation-screens'
import { knownAmong, momentOf, placeNew, type StoredMessage } from './conversation-place'
import type { FunnelDeps } from './funnel-facts'
import { applyAnglerMessage } from './incoming-message'
import { latestOf, REACHED } from './screen-facts'
import { canonicalStatus, lostKindOf, STATUS_LABELS, type InquiryStatus } from './state'
import { noteFollowUp } from '../messages/follow-up-mark'

/** A refusal with a text for the person. */
export class ConversationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConversationError'
  }
}

const NOT_FOUND = 'This inquiry does not exist any more.'
const FUTURE = 'A message cannot have a date in the future.'

// ─── Whose conversation ──────────────────────────────────────────────────────

/** An inquiry a conversation may belong to, as the screen shows it. */
export interface ClientChoice {
  id:      string
  name:    string
  country: string | null
  phase:   string
  /** E-mail, phone and Instagram name, what there is of them. */
  contact: string
}

export interface ClientProposal {
  /** "Looks like": exactly one inquiry fits. Null: a person chooses, or nobody fits. */
  best:    ClientChoice | null
  /** Everyone who may fit, the best one included, the likeliest first. */
  choices: ClientChoice[]
}

interface Wanted {
  phones?:     (string | null)[]
  emails?:     (string | null)[]
  instagrams?: (string | null)[]
  names?:      (string | null)[]
  texts?:      string[]
}
const given = (values: (string | null)[] = []) => values.filter(v => v != null && v.trim() !== '').map(v => v!.trim())

async function find(client: DbClient, wanted: Wanted) {
  const { data, error } = await client.rpc('find_client_inquiries', {
    p_phones: given(wanted.phones), p_emails: given(wanted.emails), p_instagrams: given((wanted.instagrams ?? []).map(instagramName)),
    p_names: given(wanted.names), p_texts: wanted.texts ?? [],
  })
  if (error != null) throw new Error(`clients: ${error.code}`)
  return data
}

async function choicesOf(client: DbClient, ids: string[]): Promise<ClientChoice[]> {
  if (ids.length === 0) return []
  const { data, error } = await client.from('inquiries')
    .select('id, angler_name, angler_email, angler_phone, angler_instagram, trip_country, status').in('id', ids)
  if (error != null) throw new Error(`clients: ${error.code}`)
  return data.map((row): ClientChoice => {
    const phase = canonicalStatus(row.status)
    return {
      id: row.id, name: row.angler_name, country: row.trip_country,
      phase:   STATUS_LABELS[phase as InquiryStatus] ?? phase,
      contact: contactText({ email: row.angler_email, phone: row.angler_phone, instagram: row.angler_instagram }),
    }
  }).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
}

/** "anna@example.test · +48 600 000 000 · @anna.example" */
const contactText = (c: { email: string | null; phone: string | null; instagram: string | null }): string =>
  [c.email?.trim(), c.phone?.trim(), c.instagram == null ? null : `@${c.instagram}`].filter(Boolean).join(' · ')

/**
 * Whose conversation it looks like: a phone, an e-mail or an Instagram name first, then a name together
 * with what was written. A name alone never points at anyone by itself: it is only offered for choosing.
 */
export async function proposeClients(client: DbClient, read: Pick<ScreenConversation, 'contact' | 'messages'>): Promise<ClientProposal> {
  const { name, phone, email, instagram } = read.contact
  const found = await find(client, {
    phones: [phone], emails: [email], instagrams: [instagram], names: [name],
    texts: read.messages.filter(m => m.from === 'client' && !m.cut).map(m => m.text).slice(0, 100),
  })
  const byContact = found.filter(f => f.by_phone || f.by_email || f.by_instagram)
  // Somebody of the same name with another Instagram name is somebody else.
  const byText = found.filter(f => !byContact.includes(f) && !f.other_instagram && f.name_match != null && f.shared_texts > 0)
  const byName = found.filter(f => !byContact.includes(f) && !byText.includes(f) && !f.other_instagram && f.name_match === 'full')
  const likely = byContact.length > 0 ? byContact : byText
  // One client with several inquiries: the one that holds this conversation already.
  const holding = likely.filter(f => f.shared_texts > 0)
  const best = likely.length === 1 ? likely[0] : holding.length === 1 ? holding[0] : null

  const choices = await choicesOf(client, [...new Set([...byContact, ...byText, ...byName].map(f => f.inquiry_id))])
  return { best: choices.find(c => c.id === best?.inquiry_id) ?? null, choices }
}

/** Inquiries with the same e-mail, phone or Instagram name, before a new one is created. */
export async function clientsWithContact(client: DbClient, contact: { email: string | null; phone: string | null; instagram: string | null }): Promise<ClientChoice[]> {
  const found = await find(client, { phones: [contact.phone], emails: [contact.email], instagrams: [contact.instagram] })
  return choicesOf(client, found.map(f => f.inquiry_id))
}

// ─── What is there already ───────────────────────────────────────────────────

interface Conversation {
  name:   string
  status: string
  /** Every message with the client that is not a draft, for add_conversation_messages(). */
  ids:    string[]
  stored: StoredMessage[]
}

async function conversationOf(client: DbClient, inquiryId: string): Promise<Conversation> {
  const { data: row, error } = await client.from('inquiries').select('angler_name, status, message, created_at').eq('id', inquiryId).maybeSingle()
  if (error != null) throw new Error(`inquiry: ${error.code}`)
  if (row == null) throw new ConversationError(NOT_FOUND)
  const messages = await readAll(after => client.from('messages').select('id, channel, direction, body, status, occurred_at', COUNTED)
    .eq('inquiry_id', inquiryId).eq('counterpart', 'angler').neq('status', 'draft').gt('id', after).order('id').limit(PAGE))
  const first = row.message?.trim() ?? ''
  return {
    name: row.angler_name, status: row.status, ids: messages.map(m => m.id),
    stored: [
      // The first message typed by hand into "New inquiry" is the client's too.
      ...(first === '' ? [] : [{ from: 'client' as const, text: first, at: Date.parse(row.created_at) }]),
      ...messages.filter(m => REACHED.includes(m.status) && m.channel !== 'email').map((m): StoredMessage => ({
        from: m.direction === 'inbound' ? 'client' : 'us', text: m.body, at: Date.parse(m.occurred_at),
      })),
    ],
  }
}

/** Which of the messages read are in this client's conversation already: their places in `messages`. */
export async function alreadyThere(client: DbClient, inquiryId: string, messages: ScreenMessage[]): Promise<number[]> {
  return knownAmong(messages, (await conversationOf(client, inquiryId)).stored)
}

// ─── Adding ──────────────────────────────────────────────────────────────────

export interface AddConversationParams {
  inquiryId: string
  actorId:   string
  channel:   ScreenChannel
  messages:  ConfirmedMessage[]
}
export interface AddedConversation {
  name:    string
  added:   number
  skipped: number
  /** False: the messages are saved, but the phase could not be updated. */
  phaseOk: boolean
}

const refuseFuture = (messages: ConfirmedMessage[]) => {
  if (messages.some(m => momentOf(m) > Date.now() + 60_000)) throw new ConversationError(FUTURE)
}

/** Adds what is not there yet. Nothing is sent to the client, and the automatic reply is not started. */
export async function addConversation(client: DbClient, { inquiryId, actorId, channel, messages }: AddConversationParams, funnel?: FunnelDeps): Promise<AddedConversation> {
  refuseFuture(messages)
  for (let round = 1; ; round++) {
    const there = await conversationOf(client, inquiryId)
    const fresh = placeNew(messages, there.stored)
    if (fresh.length > 0) {
      const { error } = await client.rpc('add_conversation_messages', {
        p_inquiry_id: inquiryId, p_actor: actorId, p_channel: channel, p_messages: fresh.map(m => ({ ...m })), p_known: there.ids,
      })
      // Another message came in between the read and the write (a second click, the client): compare again.
      if (error?.code === 'FA409' && round < 4) continue
      if (error?.code === 'P0002') throw new ConversationError(NOT_FOUND)
      if (error != null) throw new Error(`add_conversation_messages: ${error.code}`)
      const ours = fresh.filter(m => m.from === 'us').at(-1)
      if (ours != null) await noteFollowUp(client, inquiryId, m => Date.parse(m.at) === Date.parse(ours.at), { kind: 'admin', id: actorId })
    }
    const phaseOk = await phaseAfter(client, inquiryId, channel, messages, funnel).then(() => true, (error: unknown) => {
      console.error(`[conversation] ${inquiryId}: saved, the phase was not updated:`, error instanceof Error ? error.name : 'unknown error')
      return false
    })
    return { name: there.name, added: fresh.length, skipped: messages.length - fresh.length, phaseOk }
  }
}

/**
 * A client's message changes the phase as it always does (applyAnglerMessage), but only when it is newer
 * than the present phase: an old conversation added later changes nothing (tj, 2026-12-25). For a client who
 * went silent it only has to be newer than our last message, which applyAnglerMessage() checks (FA-A.47). Looks at all
 * the messages, not only the new ones, so adding again repairs a phase that failed the first time.
 */
async function phaseAfter(client: DbClient, inquiryId: string, channel: ScreenChannel, messages: ConfirmedMessage[], funnel?: FunnelDeps): Promise<void> {
  const written = messages.filter(m => m.from === 'client').map(momentOf)
  if (written.length === 0) return
  const [{ data: row, error }, { data: changes, error: eventsError }] = await Promise.all([
    client.from('inquiries').select('status, lost_reason_code, created_at').eq('id', inquiryId).single(),
    client.from('inquiry_events').select('to_status, occurred_at').eq('inquiry_id', inquiryId).eq('type', 'status.changed')
      .order('occurred_at', { ascending: false }).limit(1),
  ])
  if (error != null || eventsError != null) throw new Error('the phase could not be read')
  const latest = Math.max(...written)
  if (lostKindOf(row) !== 'silent' && latest <= Date.parse(latestOf(row.created_at, changes[0]?.occurred_at))) return
  await applyAnglerMessage(client, { inquiryId, channel, source: 'import', receivedAt: new Date(latest).toISOString(), funnel })
}

// ─── An e-mail for a card without one ────────────────────────────────────────

export async function addEmail(client: DbClient, { inquiryId, actorId, email }: { inquiryId: string; actorId: string; email: string }): Promise<void> {
  const { error } = await client.rpc('set_inquiry_email', { p_inquiry_id: inquiryId, p_actor: actorId, p_email: email })
  if (error?.code === 'FA409') throw new ConversationError('This client has an e-mail already. The current state is shown.')
  if (error?.code === 'P0002') throw new ConversationError(NOT_FOUND)
  if (error != null) throw new Error(`set_inquiry_email: ${error.code}`)
}
