/**
 * Newsletters written in the panel (`newsletters`, FA-7.22).
 *
 * SERVER-ONLY: the service-role client. Every caller that writes has checked who is calling
 * (`requireStaff()`, or the site's own role check) and passes that person's id. The steps from draft
 * to sent, and what may still change on the way, are enforced by the database (newsletters_guard).
 * A step is one conditional write: `false` means that someone else took it first.
 */
import { createHash } from 'node:crypto'
import type { Database, Json } from './database.types'
import { createServiceClient } from './server'
import {
  newsletterContentSchema, SIGNATURES, type NewsletterContent, type NewsletterDraft, type Signature,
} from './shared/newsletter/content'
import { NEWSLETTER_FOOTER_SLUG, newsletterFooterSchema, type NewsletterFooter } from './shared/newsletter/footer'

type Row = Database['public']['Tables']['newsletters']['Row']
type Change = Database['public']['Tables']['newsletters']['Update']

const STATUSES = ['draft', 'scheduled', 'sending', 'sent', 'failed'] as const
export type NewsletterStatus = (typeof STATUSES)[number]

export interface Newsletter {
  id:                  string
  status:              NewsletterStatus
  subject:             string
  inboxText:           string
  /** Null: the stored content cannot be read as a newsletter. */
  content:             NewsletterContent | null
  signature:           Signature
  html:                string | null
  text:                string | null
  testedHash:          string | null
  scheduledAt:         string | null
  campaignRequestedAt: string | null
  sentAt:              string | null
  recipientCount:      number | null
  failure:             string | null
  createdAt:           string
  /** Doubles as the version: a write names the one it read, so nobody overwrites a newer draft. */
  updatedAt:           string
  updatedBy:           string | null
  sentBy:              string | null
}

const table = () => createServiceClient().from('newsletters')

function toNewsletter(row: Row): Newsletter {
  const content = newsletterContentSchema.safeParse(row.content)
  return {
    id: row.id, status: STATUSES.find(s => s === row.status) ?? 'failed', subject: row.subject, inboxText: row.inbox_text,
    content: content.success ? content.data : null, signature: SIGNATURES.find(s => s === row.signature) ?? 'krzychu',
    html: row.html, text: row.body_text, testedHash: row.tested_hash,
    scheduledAt: row.scheduled_at, campaignRequestedAt: row.campaign_requested_at, sentAt: row.sent_at,
    recipientCount: row.recipient_count, failure: row.failure,
    createdAt: row.created_at, updatedAt: row.updated_at, updatedBy: row.updated_by, sentBy: row.sent_by,
  }
}

/** The same as `public.newsletter_content_hash()`: the database compares the two before anything goes out. */
export const newsletterHash = (mail: { subject: string; inboxText: string; html: string; text: string }): string =>
  createHash('sha256').update([mail.subject, mail.inboxText, mail.html, mail.text].join('\n')).digest('hex')

// ─── Reads ────────────────────────────────────────────────────────────────────

/** For the list: everything but the mail itself, the newest change first, with the names of the people. */
export async function listNewsletters(): Promise<(Pick<Newsletter, 'id' | 'status' | 'subject' | 'scheduledAt' | 'campaignRequestedAt' | 'sentAt' | 'recipientCount' | 'failure' | 'updatedAt'> & { changedBy: string | null; sentByName: string | null })[]> {
  const { data, error } = await table()
    .select('id, status, subject, scheduled_at, campaign_requested_at, sent_at, recipient_count, failure, updated_at, updated_by, sent_by')
    .order('updated_at', { ascending: false }).limit(300)
  if (error != null) throw new Error(`newsletters read failed: ${error.message}`)
  const people = [...new Set(data.flatMap(row => [row.updated_by, row.sent_by]).filter(id => id != null))]
  const names = new Map<string, string | null>()
  if (people.length > 0) {
    const read = await createServiceClient().from('profiles').select('id, full_name').in('id', people)
    if (read.error != null) throw new Error(`profiles read failed: ${read.error.message}`)
    for (const person of read.data) names.set(person.id, person.full_name)
  }
  const nameOf = (id: string | null) => id == null ? null : names.get(id) ?? null
  return data.map(row => ({
    id: row.id, status: STATUSES.find(s => s === row.status) ?? 'failed', subject: row.subject, scheduledAt: row.scheduled_at,
    campaignRequestedAt: row.campaign_requested_at, sentAt: row.sent_at, recipientCount: row.recipient_count, failure: row.failure,
    updatedAt: row.updated_at, changedBy: nameOf(row.updated_by), sentByName: nameOf(row.sent_by),
  }))
}

export async function getNewsletter(id: string): Promise<Newsletter | null> {
  const { data, error } = await table().select('*').eq('id', id).maybeSingle()
  if (error != null) throw new Error(`newsletters read failed: ${error.message}`)
  return data == null ? null : toNewsletter(data)
}

// ─── Drafts ───────────────────────────────────────────────────────────────────

const columnsOf = (draft: NewsletterDraft) => ({
  subject: draft.subject, inbox_text: draft.inboxText, signature: draft.signature, content: draft.content satisfies Json,
})

export async function createNewsletter(draft: NewsletterDraft, actorId: string): Promise<string> {
  const { data, error } = await table().insert({ ...columnsOf(draft), created_by: actorId, updated_by: actorId }).select('id').single()
  if (error != null) throw new Error(`newsletters insert failed: ${error.message}`)
  return data.id
}

/** One step of one newsletter, taken only from the state it was read in. The new version, or null when it is not in that state any more. */
async function step(id: string, from: { status: NewsletterStatus; version?: string; campaign?: false }, change: Change): Promise<string | null> {
  let write = table().update(change).eq('id', id).eq('status', from.status)
  if (from.version != null) write = write.eq('updated_at', from.version)
  if (from.campaign === false) write = write.is('campaign_requested_at', null)
  const { data, error } = await write.select('updated_at')
  if (error != null) throw new Error(`newsletters update failed: ${error.message}`)
  return data[0]?.updated_at ?? null
}

/** Saves the draft over the version it was read in; null when it changed since, or is a draft no more. */
export const saveNewsletter = (id: string, version: string, draft: NewsletterDraft, actorId: string) =>
  step(id, { status: 'draft', version }, { ...columnsOf(draft), updated_by: actorId })

/** Removes a draft; false when it is not one. */
export async function deleteNewsletter(id: string, actorId: string): Promise<boolean> {
  const { data, error } = await createServiceClient().rpc('newsletter_delete_draft', { p_id: id, p_actor: actorId })
  if (error != null) throw new Error(`newsletters delete failed: ${error.message}`)
  return data
}

// ─── The way out ──────────────────────────────────────────────────────────────

type Mail = { html: string; text: string }

/** Keeps the mail that went out as a test of this version. */
export const recordTest = (id: string, version: string, mail: Mail, hash: string, actorId: string) =>
  step(id, { status: 'draft', version }, { html: mail.html, body_text: mail.text, tested_hash: hash, tested_at: new Date().toISOString(), updated_by: actorId })

export const scheduleNewsletter = (id: string, version: string, at: string, actorId: string) =>
  step(id, { status: 'draft', version }, { status: 'scheduled', scheduled_at: at, sent_by: actorId, updated_by: actorId })

export const cancelSchedule = (id: string, actorId: string) =>
  step(id, { status: 'scheduled' }, { status: 'draft', scheduled_at: null, sent_by: null, updated_by: actorId })

/** Takes a draft for sending. Of two people pressing Send at once, one gets null. */
export const claimDraft = (id: string, version: string, actorId: string) =>
  step(id, { status: 'draft', version }, { status: 'sending', sending_at: new Date().toISOString(), sent_by: actorId, updated_by: actorId })

/** Takes a scheduled newsletter for sending; the person who scheduled it stays its sender. */
export const claimScheduled = (id: string) =>
  step(id, { status: 'scheduled' }, { status: 'sending', sending_at: new Date().toISOString() })

/** Written just before Resend is asked for the campaign: from here on there is no way back to a draft. */
export const markCampaignRequested = (id: string) =>
  step(id, { status: 'sending', campaign: false }, { campaign_requested_at: new Date().toISOString() })

export const markSent = (id: string, broadcastId: string, recipients: number) =>
  step(id, { status: 'sending' }, { status: 'sent', sent_at: new Date().toISOString(), recipient_count: recipients, resend_broadcast_id: broadcastId })

export const markFailed = (id: string, failure: string) => step(id, { status: 'sending' }, { status: 'failed', failure })

/** Back to a draft, only while Resend was never asked: nothing went out. */
export const reopenNewsletter = (id: string, from: 'sending' | 'failed', actorId: string | null) =>
  step(id, { status: from, campaign: false }, {
    status: 'draft', scheduled_at: null, sending_at: null, sent_by: null, failure: null, ...(actorId != null ? { updated_by: actorId } : {}),
  })

/** Scheduled newsletters whose time has come, and those left in the middle of sending since before `stuckBefore`. */
export async function dueNewsletters(now: Date, stuckBefore: Date): Promise<{ due: string[]; stuck: { id: string; asked: boolean }[] }> {
  const due = await table().select('id').eq('status', 'scheduled').lte('scheduled_at', now.toISOString()).order('scheduled_at')
  const stuck = await table().select('id, campaign_requested_at').eq('status', 'sending').lt('sending_at', stuckBefore.toISOString())
  if (due.error != null || stuck.error != null) throw new Error(`newsletters read failed: ${(due.error ?? stuck.error)?.message}`)
  return { due: due.data.map(row => row.id), stuck: stuck.data.map(row => ({ id: row.id, asked: row.campaign_requested_at != null })) }
}

// ─── The footer ───────────────────────────────────────────────────────────────

/** Throws when the footer cannot be read: no newsletter goes out without it. */
export async function getNewsletterFooter(): Promise<NewsletterFooter> {
  const { data, error } = await createServiceClient().from('site_pages').select('texts').eq('slug', NEWSLETTER_FOOTER_SLUG).single()
  if (error != null) throw new Error(`newsletter footer read failed: ${error.message}`)
  return newsletterFooterSchema.parse(data.texts)
}

export async function saveNewsletterFooter(texts: NewsletterFooter, actorId: string): Promise<void> {
  const { data, error } = await createServiceClient().from('site_pages')
    .update({ texts, updated_by: actorId, updated_at: new Date().toISOString() }).eq('slug', NEWSLETTER_FOOTER_SLUG).select('id')
  if (error != null || data.length === 0) throw new Error(`newsletter footer save failed: ${error?.message ?? 'no row'}`)
}
