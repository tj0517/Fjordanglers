/**
 * Data layer for the bot instructions editor (FA-A.18).
 *
 * Reads the active instructions/tone entry, saves with optimistic locking,
 * lists the audit history, restores a past version, and lists recent
 * inquiries for the try-out dropdown. SERVER-ONLY.
 *
 * Every write receives actorId from the caller (requireStaff() result) and
 * stores it as updated_by — the audit trigger picks that up.
 *
 * No .from() outside this file: the page and actions import only these functions.
 */

import { createServiceClient } from './server'

// ─── Types ───────────────────────────────────────────────────────────────────

export type InstructionKind = 'instructions' | 'tone'

export interface ActiveKnowledgeEntry {
  id:        string
  kind:      InstructionKind
  title:     string
  body:      string
  updatedAt: string
  /** Display name of the last editor; null when the row was never changed in the panel. */
  updatedBy: string | null
}

export interface KnowledgeHistoryEntry {
  auditId:   string
  changedAt: string
  changedBy: string | null
  /** Display name of the person. */
  changedByName: string | null
  /** The body text AT this point (new_data for a change, old_data for the initial version). */
  body:      string
  /** True for the synthetic "initial version" entry derived from the oldest row's old_data. */
  isInitial: boolean
}

export interface RecentInquiry {
  id:        string
  anglerName: string | null
  country:   string | null
  createdAt: string
}

// ─── Read ─────────────────────────────────────────────────────────────────────

/**
 * Returns the single active entry of the given kind, or null when none or
 * more than one active entry exists (the page shows an error in that case).
 */
export async function getActiveKnowledgeEntry(kind: InstructionKind): Promise<ActiveKnowledgeEntry | null> {
  const db = createServiceClient()

  const { data, error } = await db
    .from('agent_knowledge')
    .select('id, kind, title, body, updated_at, updated_by')
    .eq('kind', kind)
    .eq('active', true)

  if (error != null) throw new Error(`agent_knowledge read failed: ${error.message}`)
  if ((data ?? []).length !== 1) return null

  const row = data![0]

  // Resolve display name
  let updatedBy: string | null = null
  if (row.updated_by != null) {
    const { data: profile } = await db
      .from('profiles')
      .select('full_name')
      .eq('id', row.updated_by)
      .maybeSingle()
    updatedBy = profile?.full_name ?? null
  }

  return {
    id:        row.id as string,
    kind:      row.kind as InstructionKind,
    title:     row.title as string,
    body:      row.body as string,
    updatedAt: row.updated_at as string,
    updatedBy,
  }
}

// ─── Save with optimistic lock ────────────────────────────────────────────────

export type SaveKnowledgeResult =
  | { saved: true }
  | { saved: false; conflict: true }
  | { saved: false; conflict: false; error: string }

/**
 * Updates the body of an instructions or tone entry. Checks that updated_at
 * still matches what was read when the editor was opened (optimistic lock).
 * Returns conflict: true when someone else saved in the meantime.
 */
export async function saveKnowledgeBody(
  id:                 string,
  body:               string,
  actorId:            string,
  expectedUpdatedAt:  string,
): Promise<SaveKnowledgeResult> {
  const db = createServiceClient()

  const { data, error } = await db
    .from('agent_knowledge')
    .update({ body, updated_by: actorId })
    .eq('id', id)
    .eq('updated_at', expectedUpdatedAt)
    .select('id')

  if (error != null) return { saved: false, conflict: false, error: error.message }
  if ((data ?? []).length === 0) return { saved: false, conflict: true }
  return { saved: true }
}

// ─── History ──────────────────────────────────────────────────────────────────

/**
 * Returns the change history for one entry, newest first.
 * Each row represents a version the user can view or restore.
 * The last row is a synthetic "initial version" built from the oldest
 * audit row's old_data — the state from before any change was made.
 */
export async function listKnowledgeHistory(entryId: string): Promise<KnowledgeHistoryEntry[]> {
  const db = createServiceClient()

  const { data, error } = await db
    .from('audit_log')
    .select('id, changed_at, changed_by, old_data, new_data')
    .eq('table_name', 'agent_knowledge')
    .eq('record_id', entryId)
    .order('changed_at', { ascending: false })

  if (error != null) throw new Error(`audit_log read failed: ${error.message}`)
  const rows = data ?? []
  if (rows.length === 0) return []

  // Resolve all unique changed_by ids in one query
  const userIds = [...new Set(rows.map(r => r.changed_by as string | null).filter(Boolean))] as string[]
  const nameMap = new Map<string, string>()
  if (userIds.length > 0) {
    const { data: profiles } = await db
      .from('profiles')
      .select('id, full_name')
      .in('id', userIds)
    for (const p of profiles ?? []) {
      nameMap.set(p.id as string, p.full_name as string ?? '')
    }
  }

  const entries: KnowledgeHistoryEntry[] = rows.map(r => ({
    auditId:       r.id as string,
    changedAt:     r.changed_at as string,
    changedBy:     r.changed_by as string | null,
    changedByName: r.changed_by != null ? (nameMap.get(r.changed_by as string) ?? null) : null,
    body:          (r.new_data as Record<string, string>).body,
    isInitial:     false,
  }))

  // Add the initial version: the body from before the oldest change
  const oldest = rows[rows.length - 1]
  const initialBody = (oldest.old_data as Record<string, string>).body
  entries.push({
    auditId:       oldest.id as string,
    changedAt:     oldest.changed_at as string,
    changedBy:     null,
    changedByName: null,
    body:          initialBody,
    isInitial:     true,
  })

  return entries
}

// ─── Restore ──────────────────────────────────────────────────────────────────

/**
 * Restores the entry to a past body by writing it as a new change.
 * Returns the same result type as saveKnowledgeBody.
 */
export async function restoreKnowledgeBody(
  id:        string,
  body:      string,
  actorId:   string,
): Promise<SaveKnowledgeResult> {
  // Read the current updated_at to pass as the expected value
  const db = createServiceClient()
  const { data, error } = await db
    .from('agent_knowledge')
    .select('updated_at')
    .eq('id', id)
    .single()

  if (error != null || data == null) return { saved: false, conflict: false, error: 'Entry not found' }

  return saveKnowledgeBody(id, body, actorId, data.updated_at as string)
}

// ─── Recent inquiries for try-out ─────────────────────────────────────────────

/** The 20 newest inquiries, for the try-out dropdown on the editor page. */
export async function listRecentInquiriesForTry(): Promise<RecentInquiry[]> {
  const db = createServiceClient()

  const { data, error } = await db
    .from('inquiries')
    .select('id, angler_name, trip_country, created_at')
    .order('created_at', { ascending: false })
    .limit(20)

  if (error != null) throw new Error(`inquiries read failed: ${error.message}`)

  return (data ?? []).map(r => ({
    id:         r.id as string,
    anglerName: r.angler_name as string | null,
    country:    r.trip_country as string | null,
    createdAt:  r.created_at as string,
  }))
}
