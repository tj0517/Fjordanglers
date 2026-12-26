'use server'

import { dataChanged } from '@/lib/data-changed'
import { z } from 'zod'
import { requireStaff } from '@fa/db/auth/guards'
import {
  getActiveKnowledgeEntry,
  listKnowledgeHistory,
  listRecentInquiriesForTry,
  restoreKnowledgeBody,
  saveKnowledgeBody,
  type ActiveKnowledgeEntry,
  type KnowledgeHistoryEntry,
  type RecentInquiry,
} from '@fa/db/agent-knowledge'
import { askSite, SiteError } from '@/lib/cms/public-site'

// Each action: requireStaff() first, validate, call the data layer.

const KIND = z.enum(['instructions', 'tone'])
const UUID = z.string().uuid()
// B9: validate on server (not blank, not too long) but do NOT trim before storing.
const BODY = z
  .string()
  .max(32_000, 'The text is too long.')
  .refine(s => s.trim().length > 0, 'The text cannot be empty.')

// ─── Types ─────────────────────────────────────────────────────────────────────

export type LoadResult =
  | { ok: true; entry: ActiveKnowledgeEntry }
  | { ok: false; noEntry: true }                        // zero or several active entries
  | { ok: false; noEntry: false; message: string }     // DB / connection error

export type SaveResult =
  | { ok: true; newUpdatedAt: string; newUpdatedByName: string | null }
  | { ok: false; conflict: true; message: string }
  | { ok: false; conflict: false; message: string }

export type TryResult =
  | { ok: true; text: string }
  | { ok: false; message: string }

export type HistoryResult =
  | { ok: true; entries: KnowledgeHistoryEntry[] }
  | { ok: false; message: string }

export type InquiryListResult =
  | { ok: true; inquiries: RecentInquiry[] }
  | { ok: false; message: string }

// ─── Load ──────────────────────────────────────────────────────────────────────

export async function loadBotInstruction(input: unknown): Promise<LoadResult> {
  await requireStaff()
  const parsed = z.object({ kind: KIND }).safeParse(input)
  if (!parsed.success) return { ok: false, noEntry: false, message: 'Invalid kind.' }

  try {
    const entry = await getActiveKnowledgeEntry(parsed.data.kind)
    if (entry == null) return { ok: false, noEntry: true }
    return { ok: true, entry }
  } catch (err) {
    console.error('[admin/bot-instructions] load failed:', err instanceof Error ? err.message : err)
    return { ok: false, noEntry: false, message: 'Could not load the entry. Please try again.' }
  }
}

// ─── Save ──────────────────────────────────────────────────────────────────────

export async function saveBotInstruction(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = z.object({ id: UUID, body: BODY, expectedUpdatedAt: z.string() }).safeParse(input)
  if (!parsed.success) return { ok: false, conflict: false, message: parsed.error.issues[0]?.message ?? 'Invalid input.' }

  try {
    // B9: pass body as-is; the data layer stores exactly what was typed.
    const result = await saveKnowledgeBody(parsed.data.id, parsed.data.body, userId, parsed.data.expectedUpdatedAt)
    if (result.saved) {
      await dataChanged('/bot-settings/instructions')
      return { ok: true, newUpdatedAt: result.newUpdatedAt, newUpdatedByName: result.newUpdatedByName }
    }
    if (result.conflict) {
      return { ok: false, conflict: true, message: 'Someone else changed this while you were editing. Reload to see their version.' }
    }
    return { ok: false, conflict: false, message: result.error }
  } catch (err) {
    console.error('[admin/bot-instructions] save failed:', err instanceof Error ? err.message : err)
    return { ok: false, conflict: false, message: 'Not saved. Please try again.' }
  }
}

// ─── Restore ───────────────────────────────────────────────────────────────────

export async function restoreBotInstruction(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = z.object({
    id:                UUID,
    auditId:           UUID,
    isInitial:         z.boolean(),
    expectedUpdatedAt: z.string(),
  }).safeParse(input)
  if (!parsed.success) return { ok: false, conflict: false, message: parsed.error.issues[0]?.message ?? 'Invalid input.' }

  try {
    const result = await restoreKnowledgeBody(
      parsed.data.id,
      parsed.data.auditId,
      parsed.data.isInitial,
      userId,
      parsed.data.expectedUpdatedAt,
    )
    if (result.saved) {
      await dataChanged('/bot-settings/instructions')
      return { ok: true, newUpdatedAt: result.newUpdatedAt, newUpdatedByName: result.newUpdatedByName }
    }
    if (result.conflict) {
      return { ok: false, conflict: true, message: 'The entry changed while you were restoring. Please reload and try again.' }
    }
    return { ok: false, conflict: false, message: result.error }
  } catch (err) {
    console.error('[admin/bot-instructions] restore failed:', err instanceof Error ? err.message : err)
    return { ok: false, conflict: false, message: 'Could not restore. Please try again.' }
  }
}

// ─── History ───────────────────────────────────────────────────────────────────

export async function listBotHistory(input: unknown): Promise<HistoryResult> {
  await requireStaff()
  const parsed = z.object({ kind: KIND }).safeParse(input)
  if (!parsed.success) return { ok: false, message: 'Invalid kind.' }

  try {
    const entries = await listKnowledgeHistory(parsed.data.kind)
    return { ok: true, entries }
  } catch (err) {
    console.error('[admin/bot-instructions] history failed:', err instanceof Error ? err.message : err)
    return { ok: false, message: 'Could not load history. Please try again.' }
  }
}

// ─── Recent inquiries for try-out ──────────────────────────────────────────────

export async function listBotTryInquiries(): Promise<InquiryListResult> {
  await requireStaff()
  try {
    const inquiries = await listRecentInquiriesForTry()
    return { ok: true, inquiries }
  } catch (err) {
    console.error('[admin/bot-instructions] inquiries failed:', err instanceof Error ? err.message : err)
    return { ok: false, message: 'Could not load inquiries.' }
  }
}

// ─── Try-out ───────────────────────────────────────────────────────────────────

const TryAnswer = z.object({ text: z.string() })

export async function tryBotInstruction(input: unknown): Promise<TryResult> {
  const { userId } = await requireStaff()
  const parsed = z.object({
    inquiryId: UUID,
    kind:      KIND,
    body:      BODY,
  }).safeParse(input)
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? 'Invalid input.' }

  try {
    const raw = await askSite('/api/bot-instructions-try', { actorId: userId, ...parsed.data }, 90_000)
    const answer = TryAnswer.safeParse(raw)
    if (!answer.success) return { ok: false, message: 'The try-out could not be completed. Please try again.' }
    return { ok: true, text: answer.data.text }
  } catch (err) {
    if (err instanceof SiteError) {
      const reason = err.reason
      // B11: only 422 "nothing to draft from" messages are user-facing.
      if (reason != null && err.status === 422) return { ok: false, message: reason }
    }
    console.error('[admin/bot-instructions] try failed:', err instanceof Error ? err.message : err)
    return { ok: false, message: 'The try-out could not be completed. Please try again.' }
  }
}
