'use server'

import { dataChanged } from '@/lib/data-changed'
import { z } from 'zod'
import { requireStaff } from '@fa/db/auth/guards'
import { createServiceClient } from '@fa/db/server'
import { ALL_COUNTRIES } from '@fa/db/shared/all-countries'
import {
  INQUIRY_ORIGINS, instagramName, MESSAGE_MAX_LENGTH, MESSAGES_MAX, SCREEN_CHANNELS, SCREENSHOTS_MAX, SCREENSHOTS_MAX_BYTES,
  SCREENSHOTS_SEVERAL_CLIENTS_STATUS, SCREENSHOTS_SEVERAL_CLIENTS_TEXT, SCREENSHOTS_TOO_MANY_TEXT, SCREENSHOTS_UNREADABLE_TEXT, type ScreenConversation,
} from '@fa/db/shared/conversation-screens'
import { ScreenConversationSchema } from '@fa/core/ai/read-conversation'
import {
  addConversation, addEmail, alreadyThere, clientsWithContact, ConversationError, proposeClients, type ClientChoice, type ClientProposal,
} from '@fa/core/inquiries/conversation-import'
import { createPanelInquiry } from '@fa/core/inquiries/create'
import { HistoryError } from '@fa/core/inquiries/history'
import { askSite, SiteError } from '@/lib/cms/public-site'
import { funnelDeps } from '@/lib/core-deps'
import type { SaveResult } from '@/lib/save-result'

// Conversations from screenshots and "New inquiry" (FA-A.37). Who is calling first, then the shape of the
// input. Reading and comparing write nothing; only addToConversation, createInquiry and addInquiryEmail
// do, after a person confirmed. Logs carry no text, name or contact. Arguments are `unknown`: anyone can
// post anything to a server action.

type Failed = { ok: false; message: string }
const BAD_INPUT: Failed = { ok: false, message: 'Not saved: this value is not valid.' }
const NOT_SAVED: Failed = { ok: false, message: 'Not saved. Please try again.' }
const failed = (what: string, error: unknown): void => {
  console.error(`[admin/conversations] ${what} failed:`, error instanceof Error ? error.message : 'unknown error')
}

export type ReadScreenshotsAnswer = Failed | {
  ok: true
  conversation: ScreenConversation
  proposal:     ClientProposal
  /** Places of the messages that the proposed client's conversation holds already. */
  known:        number[]
}

/** Sends the screenshots to the site, which asks the AI, and looks up whose conversation it is. Saves nothing. */
export async function readScreenshots(form: unknown): Promise<ReadScreenshotsAnswer> {
  const { userId } = await requireStaff()
  if (!(form instanceof FormData)) return BAD_INPUT
  const pictures = form.getAll('screenshot').filter(f => f instanceof File)
  const days = form.getAll('takenOn').filter(d => typeof d === 'string')
  if (pictures.length > SCREENSHOTS_MAX) return { ok: false, message: SCREENSHOTS_TOO_MANY_TEXT }
  if (pictures.length === 0 || days.length !== pictures.length || pictures.reduce((sum, f) => sum + f.size, 0) > SCREENSHOTS_MAX_BYTES) return BAD_INPUT

  // A form of our own: nothing else a caller put in goes on to the site.
  const onward = new FormData()
  onward.append('actorId', userId)
  pictures.forEach((picture, i) => {
    onward.append('screenshot', picture, 'screenshot')
    onward.append('takenOn', days[i])
  })
  try {
    const conversation = ScreenConversationSchema.parse(await askSite('/api/conversation-read', onward, 110_000))
    const db = createServiceClient()
    const proposal = await proposeClients(db, conversation)
    const known = proposal.best == null ? [] : await alreadyThere(db, proposal.best.id, conversation.messages)
    return { ok: true, conversation, proposal, known }
  } catch (error) {
    if (error instanceof SiteError && error.status === SCREENSHOTS_SEVERAL_CLIENTS_STATUS) return { ok: false, message: SCREENSHOTS_SEVERAL_CLIENTS_TEXT }
    // A ZodError quotes what it refused: its kind is enough.
    failed('read', error instanceof z.ZodError ? new Error('the answer does not match the schema') : error)
    return { ok: false, message: SCREENSHOTS_UNREADABLE_TEXT }
  }
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const MessageInput = z.object({
  from: z.enum(['client', 'us']), text: z.string().trim().min(1).max(MESSAGE_MAX_LENGTH), day: z.iso.date(), time, check: z.boolean(), cut: z.boolean(),
})
const channel = z.enum(SCREEN_CHANNELS)
const messages = z.array(MessageInput).min(1).max(MESSAGES_MAX)

const CompareInput = z.object({ inquiryId: z.uuid(), messages: z.array(MessageInput.extend({ day: z.iso.date().nullable() })).min(1).max(MESSAGES_MAX) })

/** Which messages another client's conversation holds already ("Change client"). */
export async function compareConversation(input: unknown): Promise<Failed | { ok: true; known: number[] }> {
  await requireStaff()
  const parsed = CompareInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  try {
    return { ok: true, known: await alreadyThere(createServiceClient(), parsed.data.inquiryId, parsed.data.messages) }
  } catch (error) {
    if (error instanceof ConversationError) return { ok: false, message: error.message }
    failed('compare', error)
    return { ok: false, message: 'The conversation could not be loaded. Please try again.' }
  }
}

const AddInput = z.object({ inquiryId: z.uuid(), channel, messages })

export async function addToConversation(input: unknown): Promise<Failed | { ok: true; name: string; added: number; phaseOk: boolean }> {
  const { userId } = await requireStaff()
  const parsed = AddInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  try {
    const { name, added, phaseOk } = await addConversation(createServiceClient(), { ...parsed.data, actorId: userId }, funnelDeps)
    return { ok: true, name, added, phaseOk }
  } catch (error) {
    if (error instanceof ConversationError) return { ok: false, message: error.message }
    failed('add', error)
    return NOT_SAVED
  } finally {
    await dataChanged('/inquiries')
    await dataChanged(`/inquiries/${parsed.data.inquiryId}`)
  }
}

const optional = (max: number) => z.string().trim().max(max).transform(value => (value === '' ? null : value))
const CreateInput = z.object({
  id:        z.uuid(),
  name:      z.string().trim().min(1).max(200),
  email:     z.union([z.literal('').transform(() => null), z.email().max(200)]),
  phone:     optional(40).refine(value => value == null || value.replace(/\D/g, '').length >= 6),
  instagram: z.string().trim().max(200).transform((value, context) => {
    if (value === '') return null
    const name = instagramName(value)
    if (name == null) context.addIssue({ code: 'custom', message: 'not an Instagram name' })
    return name
  }),
  country:   z.union([z.literal('').transform(() => null), z.enum(ALL_COUNTRIES)]),
  dates:     z.array(z.iso.date()).max(31).transform(days => [...new Set(days)].sort()),
  people:    z.number().int().min(1).max(50).nullable(),
  origin:    z.enum(INQUIRY_ORIGINS).nullable(),
  receivedOn: z.iso.date(),
  message:   optional(MESSAGE_MAX_LENGTH),
  conversation: z.object({ channel, messages }).nullable(),
  /** The person saw who has this contact already and wants another inquiry. */
  anyway:    z.boolean(),
})
const FIELD_ERRORS: Record<string, string> = {
  name: 'Enter a name.', email: 'This e-mail address is not valid.', phone: 'This phone number is not valid.', instagram: 'This Instagram name is not valid.',
  people: 'Enter the number of people, 1 to 50.', receivedOn: 'Enter the date it arrived.', dates: 'One of the dates is not valid.',
}

export type CreateInquiryAnswer = Failed | { ok: true; id: string; name: string } | { ok: false; message: null; exists: ClientChoice[] }

export async function createInquiry(input: unknown): Promise<CreateInquiryAnswer> {
  const { userId } = await requireStaff()
  const parsed = CreateInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: FIELD_ERRORS[String(parsed.error.issues[0]?.path[0])] ?? BAD_INPUT.message }
  const { anyway, ...inquiry } = parsed.data
  if (inquiry.email == null && inquiry.phone == null && inquiry.instagram == null) return { ok: false, message: 'Enter an e-mail, a phone number or an Instagram name.' }
  try {
    const db = createServiceClient()
    // The same form sent twice finds the inquiry it has just made: that is not another client.
    const exists = anyway ? [] : (await clientsWithContact(db, inquiry)).filter(c => c.id !== inquiry.id)
    if (exists.length > 0) return { ok: false, message: null, exists }
    const id = await createPanelInquiry(db, { ...inquiry, actorId: userId })
    await dataChanged('/inquiries')
    return { ok: true, id, name: inquiry.name }
  } catch (error) {
    if (error instanceof HistoryError) return { ok: false, message: 'A date cannot be in the future.' }
    failed('create', error)
    return NOT_SAVED
  }
}

const EmailInput = z.object({ inquiryId: z.uuid(), email: z.string().trim().pipe(z.email().max(200)) })

/** An e-mail for a card without one; an e-mail that is there is never replaced. */
export async function addInquiryEmail(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = EmailInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'refused', message: FIELD_ERRORS.email }
  const { inquiryId, email } = parsed.data
  try {
    await addEmail(createServiceClient(), { inquiryId, email, actorId: userId })
    return { ok: true }
  } catch (error) {
    if (error instanceof ConversationError) return { ok: false, reason: 'stale', message: error.message }
    failed('e-mail', error)
    return { ok: false, reason: 'refused', message: NOT_SAVED.message }
  } finally {
    await dataChanged('/inquiries')
    await dataChanged(`/inquiries/${inquiryId}`)
  }
}
