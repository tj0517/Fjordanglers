'use server'

import { dataChanged } from '@/lib/data-changed'
import { z } from 'zod'
import { requireStaff } from '@fa/db/auth/guards'
import {
  cancelSchedule, createNewsletter, deleteNewsletter, getNewsletter, reopenNewsletter, saveNewsletter, saveNewsletterFooter,
} from '@fa/db/newsletters'
import { openImageUpload } from '@fa/db/newsletter-images'
import { readBlogPost } from '@fa/db/queries'
import {
  EMPTY_HERO, newBlock, newsletterDraftSchema, type NewsletterDraft, type NewsletterImage,
} from '@fa/db/shared/newsletter/content'
import { newsletterFooterSchema } from '@fa/db/shared/newsletter/footer'
import { checkUpload, IMAGE_USES, UPLOAD_PATH } from '@fa/db/shared/newsletter/images'
import { doneAnswerSchema, imageAnswerSchema, postAnswerSchema, previewAnswerSchema, testAnswerSchema } from '@fa/db/shared/newsletter/site'
import { SITE_URL } from '@fa/db/shared/site'
import { askNewsletterSite } from '@/lib/newsletters/site'
import { polishMoment } from '@/lib/newsletters/time'

// Each action: who is calling, then the shape of the input, then one step with that person's id.
// The site checks the role again before it shows, tests, schedules or sends anything.

type No = { ok: false; message: string }
export type Done = { ok: true } | No
export type Made = { ok: true; id: string } | No
/** `version` null: not saved, someone changed the draft since. `html` null: saved, but the site gave no preview. */
export type Saved = { ok: true; version: string; html: string | null; hash: string | null } | (No & { stale?: true })

const no = (message: string): No => ({ ok: false, message })
const TRY_AGAIN = 'It did not work. Please try again.'
const GONE = 'This newsletter has changed in the meantime. Reload the page.'
const idSchema = z.strictObject({ id: z.uuid() })

function failed(what: string, error: unknown): No {
  console.error(`[admin/newsletter] ${what} failed:`, error instanceof Error ? error.message : error)
  return no(TRY_AGAIN)
}
async function refresh(id?: string): Promise<void> {
  await dataChanged('/newsletter')
  if (id != null) await dataChanged(`/newsletter/${id}`)
}

const cut = (value: string, max: number) => {
  const line = value.replace(/\s+/g, ' ').trim()
  return line.length <= max ? line : `${line.slice(0, max - 1).replace(/\s+\S*$/, '')}…`
}

/** A new draft, from a blog post (its photo, title, description and link are copied) or empty. */
export async function startNewsletter(input: unknown): Promise<Made> {
  const { userId } = await requireStaff()
  const parsed = z.strictObject({ slug: z.string().min(1).max(200).nullable() }).safeParse(input)
  if (!parsed.success) return no(TRY_AGAIN)
  try {
    const { slug } = parsed.data
    const post = slug == null ? null : await readBlogPost(slug)
    if (slug != null && post == null) return no('This post is not published.')
    const text = newBlock('text', crypto.randomUUID())
    let draft: NewsletterDraft = { subject: '', inboxText: '', signature: 'krzychu', content: { hero: EMPTY_HERO, blocks: [text] } }
    if (post != null) {
      const photos = await askNewsletterSite({ op: 'post', actorId: userId, slug: post.slug }, postAnswerSchema)
      // No photo is no reason to refuse: it can be uploaded in the draft.
      const got = photos?.ok === true ? photos : null
      draft = {
        subject: cut(post.title, 200), inboxText: cut(post.description, 300), signature: 'krzychu',
        content: {
          hero: { ...EMPTY_HERO, mode: 'photo', photo: got?.photo ?? null, eyebrow: cut(post.country ?? '', 60), title: cut(post.title.split(':')[0], 100) },
          blocks: [text, {
            id: crypto.randomUUID(), kind: 'article', image: got?.picture ?? null, alt: cut(post.imageAlt, 300), title: cut(post.title, 300),
            description: cut(post.description, 1000), button: 'Read the guide', link: `${SITE_URL}/blog/${post.slug}`,
          }],
        },
      }
    }
    const checked = newsletterDraftSchema.safeParse(draft)
    if (!checked.success) return no('This post cannot be copied. Start without a post.')
    const id = await createNewsletter(checked.data, userId)
    await refresh()
    return { ok: true, id }
  } catch (error) {
    return failed('start', error)
  }
}

/** Saves the draft over the version the person was looking at, and returns the mail it makes. */
export async function saveNewsletterDraft(input: unknown): Promise<Saved> {
  const { userId } = await requireStaff()
  const parsed = z.strictObject({ id: z.uuid(), version: z.string().max(64), draft: newsletterDraftSchema }).safeParse(input)
  if (!parsed.success) return no('Not saved: a text is too long or in the wrong place.')
  const { id, version, draft } = parsed.data
  try {
    const saved = await saveNewsletter(id, version, draft, userId)
    if (saved == null) return { ...no('Not saved: someone else changed this newsletter. Reload the page to see it.'), stale: true }
    const shown = await askNewsletterSite({ op: 'preview', actorId: userId, id, draft }, previewAnswerSchema)
    return { ok: true, version: saved, html: shown?.ok === true ? shown.html : null, hash: shown?.ok === true ? shown.hash : null }
  } catch (error) {
    return { ...failed('save', error), message: 'Not saved. Please try again.' }
  }
}

/** An address the browser may put one picture under. Type and size are checked here, by the bucket and by the site. */
export async function openNewsletterUpload(input: unknown): Promise<{ ok: true; path: string; token: string; contentType: string } | No> {
  await requireStaff()
  const parsed = z.strictObject({ name: z.string().max(300), size: z.number(), use: z.enum(IMAGE_USES) }).safeParse(input)
  if (!parsed.success) return no(TRY_AGAIN)
  const check = checkUpload(parsed.data.name, parsed.data.size, parsed.data.use)
  if (!check.ok) return check
  try {
    return { ok: true, ...(await openImageUpload(check.ext)), contentType: check.contentType }
  } catch (error) {
    return failed('upload', error)
  }
}

/** Turns the uploaded file into a picture a mail can carry. */
export async function finishNewsletterUpload(input: unknown): Promise<{ ok: true; image: NewsletterImage } | No> {
  const { userId } = await requireStaff()
  const parsed = z.strictObject({ path: z.string().regex(UPLOAD_PATH), use: z.enum(IMAGE_USES) }).safeParse(input)
  if (!parsed.success) return no(TRY_AGAIN)
  return (await askNewsletterSite({ op: 'image', actorId: userId, ...parsed.data }, imageAnswerSchema)) ?? no('The picture could not be added. Please try again.')
}

/** Sends the saved draft to the signed-in person: the recipient is their account, never an input. */
export async function testNewsletter(input: unknown): Promise<{ ok: true; hash: string; version: string } | No> {
  const { userId } = await requireStaff()
  const parsed = idSchema.safeParse(input)
  if (!parsed.success) return no(TRY_AGAIN)
  return (await askNewsletterSite({ op: 'test', actorId: userId, id: parsed.data.id }, testAnswerSchema)) ?? no('The test was not sent. Please try again.')
}

/** Day and time are on Polish clocks. */
export async function scheduleNewsletter(input: unknown): Promise<Done> {
  const { userId } = await requireStaff()
  const parsed = z.strictObject({ id: z.uuid(), day: z.string().max(10), time: z.string().max(5) }).safeParse(input)
  const at = parsed.success ? polishMoment(parsed.data.day, parsed.data.time) : null
  if (!parsed.success || at == null) return no('Choose a day and a time.')
  const { id } = parsed.data
  const result = await askNewsletterSite({ op: 'schedule', actorId: userId, id, at }, doneAnswerSchema)
  await refresh(id)
  return result ?? no('Not scheduled as far as we know. Look at the list before you try again.')
}

export async function sendNewsletter(input: unknown): Promise<Done> {
  const { userId } = await requireStaff()
  const parsed = idSchema.safeParse(input)
  if (!parsed.success) return no(TRY_AGAIN)
  const { id } = parsed.data
  const result = await askNewsletterSite({ op: 'send', actorId: userId, id }, doneAnswerSchema, 290_000)
  await refresh(id)
  // No answer says nothing about the mail; the row does, once the site is done with it.
  return result ?? no('We did not hear back, so it may have gone out. Look at the list in a few minutes before you try again.')
}

/** Takes a newsletter off the schedule; it is a draft again. */
export async function cancelNewsletter(input: unknown): Promise<Done> {
  return withRow(input, 'cancel', async (id, userId) => (await cancelSchedule(id, userId)) != null)
}

/** Opens a newsletter that was not sent as a draft again. Refused when it may have gone out. */
export async function reopenFailedNewsletter(input: unknown): Promise<Done> {
  return withRow(input, 'reopen', async (id, userId) => (await reopenNewsletter(id, 'failed', userId)) != null)
}

export async function deleteNewsletterDraft(input: unknown): Promise<Done> {
  return withRow(input, 'delete', deleteNewsletter)
}

async function withRow(input: unknown, what: string, change: (id: string, userId: string) => Promise<boolean>): Promise<Done> {
  const { userId } = await requireStaff()
  const parsed = idSchema.safeParse(input)
  if (!parsed.success) return no(TRY_AGAIN)
  try {
    const done = await change(parsed.data.id, userId)
    await refresh(parsed.data.id)
    return done ? { ok: true } : no(GONE)
  } catch (error) {
    return failed(what, error)
  }
}

/** A new draft with the same content. The original stays as it is. */
export async function copyNewsletter(input: unknown): Promise<Made> {
  const { userId } = await requireStaff()
  const parsed = idSchema.safeParse(input)
  if (!parsed.success) return no(TRY_AGAIN)
  try {
    const row = await getNewsletter(parsed.data.id)
    if (row?.content == null) return no('This newsletter cannot be copied.')
    const id = await createNewsletter({ subject: row.subject, inboxText: row.inboxText, signature: row.signature, content: row.content }, userId)
    await refresh()
    return { ok: true, id }
  } catch (error) {
    return failed('copy', error)
  }
}

/** The texts under every newsletter. The unsubscribe link itself is not a text and cannot be taken out. */
export async function saveFooter(input: unknown): Promise<Done> {
  const { userId } = await requireStaff()
  const parsed = newsletterFooterSchema.safeParse(input)
  if (!parsed.success) return no('Not saved: fill in all three, with the company name on the first line and the address under it.')
  try {
    await saveNewsletterFooter(parsed.data, userId)
  } catch (error) {
    return { ...failed('footer', error), message: 'Not saved. Please try again.' }
  }
  await refresh()
  return { ok: true }
}
