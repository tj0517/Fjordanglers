'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { importArchiveFile, type ImportResult } from '@fa/core/archive/import'
import { ArchiveError, abandonUpload, assignConversation, openUpload, skipConversation } from '@fa/db/archive/store'
import { requireStaff } from '@fa/db/auth/guards'
import type { SaveResult } from '@/lib/save-result'

// Each action: who is calling, then the shape of the input, then one function with that person's id.
// Arguments are `unknown` because anyone can post anything to a server action.

const StartInput = z.object({ fileName: z.string().trim().min(1).max(255).regex(/^[^\0]+$/) })
const UploadInput = z.object({ importId: z.uuid() })
const AssignInput = z.object({ conversationId: z.uuid(), person: z.object({ kind: z.enum(['guide', 'client']), id: z.uuid() }) })
const SkipInput = z.object({ conversationId: z.uuid() })

const refused = (message: string): SaveResult => ({ ok: false, reason: 'refused', message })

/** Only a kind and a code: an error of the database may quote the conversation. */
function logFailure(what: string, error: unknown) {
  console.error(`[admin/archive] ${what} failed:`, error instanceof Error ? error.name : 'error', error instanceof ArchiveError ? error.code : '')
}

export async function startUpload(input: unknown): Promise<{ importId: string; path: string; token: string } | null> {
  const { userId } = await requireStaff()
  const parsed = StartInput.safeParse(input)
  if (!parsed.success) return null
  try {
    return await openUpload(parsed.data.fileName, userId)
  } catch (error) {
    logFailure('opening an upload', error)
    return null
  }
}

export async function finishUpload(input: unknown): Promise<ImportResult | null> {
  const { userId } = await requireStaff()
  const parsed = UploadInput.safeParse(input)
  if (!parsed.success) return null
  try {
    return await importArchiveFile({ importId: parsed.data.importId, actorId: userId })
  } catch (error) {
    logFailure('import', error)
    return null
  } finally {
    revalidatePath('/bot-settings/import')
  }
}

export async function cancelUpload(input: unknown): Promise<void> {
  const { userId } = await requireStaff()
  const parsed = UploadInput.safeParse(input)
  if (!parsed.success) return
  await abandonUpload(parsed.data.importId, userId).catch((error: unknown) => logFailure('cancelling an upload', error))
}

async function decide(write: () => Promise<unknown>): Promise<SaveResult> {
  let result: SaveResult = { ok: true }
  try {
    await write()
  } catch (error) {
    logFailure('decision', error)
    const code = error instanceof ArchiveError ? error.code : 'failed'
    if (code === 'not_found') result = { ok: false, reason: 'stale', message: 'This conversation or person is not here any more. The current state is shown.' }
    else if (code === 'copied') result = refused('E-mails copied from inquiries cannot be skipped. You can change the person.')
    else result = refused('Not saved. Please try again.')
  }
  revalidatePath('/bot-settings/import')
  return result
}

export async function assign(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = AssignInput.safeParse(input)
  if (!parsed.success) return refused('Not saved: choose a person from the list.')
  return decide(() => assignConversation(parsed.data.conversationId, parsed.data.person, userId))
}

export async function skip(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = SkipInput.safeParse(input)
  if (!parsed.success) return refused('Not skipped. Please try again.')
  return decide(() => skipConversation(parsed.data.conversationId, userId))
}
