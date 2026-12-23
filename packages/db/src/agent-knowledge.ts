/**
 * Data layer for the bot instructions editor (FA-A.18).
 *
 * Reads the active instructions/tone entry, saves with optimistic locking,
 * lists the audit history (by kind, so entries replaced in the old panel
 * carry forward), restores a past version by audit-row id, and lists recent
 * inquiries for the try-out dropdown. SERVER-ONLY.
 *
 * Every write receives actorId from the caller (requireStaff() result) and
 * stores it as updated_by — the audit trigger picks that up.
 *
 * No .from() outside this file.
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
  updatedBy:     string | null
  updatedById:   string | null
}

export interface KnowledgeHistoryEntry {
  auditId:       string
  changedAt:     string
  changedBy:     string | null
  changedByName: string | null
  /** The body text AT this point (new_data for a change, old_data for the initial version). */
  body:      string
  /** True for the synthetic "initial version" entry derived from an entry's oldest recorded old_data. */
  isInitial: boolean
}

export interface RecentInquiry {
  id:         string
  anglerName: string | null
  country:    string | null
  createdAt:  string
}

// ─── Read ─────────────────────────────────────────────────────────────────────

/**
 * Returns the single active entry of the given kind, or null when none or
 * more than one active entry exists (the page shows an error in that case).
 * Throws on a DB error (the caller distinguishes "db error" from "no entry").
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

  let updatedBy: string | null = null
  const updatedById = row.updated_by as string | null
  if (updatedById != null) {
    const { data: profile } = await db
      .from('profiles')
      .select('full_name')
      .eq('id', updatedById)
      .maybeSingle()
    updatedBy = profile?.full_name ?? null
  }

  return {
    id:          row.id as string,
    kind:        row.kind as InstructionKind,
    title:       row.title as string,
    body:        row.body as string,
    updatedAt:   row.updated_at as string,
    updatedBy,
    updatedById,
  }
}

// ─── Save with optimistic lock ────────────────────────────────────────────────

export type SaveKnowledgeResult =
  | { saved: true; newUpdatedAt: string; newUpdatedBy: string | null; newUpdatedByName: string | null }
  | { saved: false; conflict: true }
  | { saved: false; conflict: false; error: string }

/**
 * Updates the body of an instructions or tone entry. Rejects when kind is not
 * instructions/tone or when the entry is inactive. Stores the body exactly as
 * given (no trimming) — the caller checks for blank. Returns the new updated_at
 * and editor name so the header can update without a reload.
 */
export async function saveKnowledgeBody(
  id:                string,
  body:              string,
  actorId:           string,
  expectedUpdatedAt: string,
): Promise<SaveKnowledgeResult> {
  if (!body.trim()) return { saved: false, conflict: false, error: 'The text cannot be empty.' }

  const db = createServiceClient()

  // The UPDATE itself enforces kind and active — defence in depth.
  const { data, error } = await db
    .from('agent_knowledge')
    .update({ body, updated_by: actorId })
    .eq('id', id)
    .eq('updated_at', expectedUpdatedAt)
    .eq('active', true)
    .in('kind', ['instructions', 'tone'])
    .select('updated_at')

  if (error != null) {
    console.error('[agent-knowledge] saveKnowledgeBody failed:', error.message)
    return { saved: false, conflict: false, error: 'Could not save. Please try again.' }
  }

  if ((data ?? []).length === 0) {
    // Either the version changed (conflict) or the entry is inactive/wrong kind.
    // Distinguish by reading the row.
    const { data: check } = await db
      .from('agent_knowledge')
      .select('updated_at, kind, active')
      .eq('id', id)
      .maybeSingle()
    if (check == null) return { saved: false, conflict: false, error: 'Entry not found.' }
    if (check.kind !== 'instructions' && check.kind !== 'tone') {
      return { saved: false, conflict: false, error: `The ${check.kind as string} kind cannot be edited here.` }
    }
    if (!check.active) return { saved: false, conflict: false, error: 'This entry is no longer active.' }
    return { saved: false, conflict: true }
  }

  // Resolve the editor name for the header.
  let newUpdatedByName: string | null = null
  const { data: profile } = await db
    .from('profiles')
    .select('full_name')
    .eq('id', actorId)
    .maybeSingle()
  newUpdatedByName = profile?.full_name ?? null

  return {
    saved:            true,
    newUpdatedAt:     (data![0] as { updated_at: string }).updated_at,
    newUpdatedBy:     actorId,
    newUpdatedByName,
  }
}

// ─── History ──────────────────────────────────────────────────────────────────

/**
 * Returns the change history for the given kind. Queries by kind in new_data so
 * an entry replaced in the old panel carries earlier versions forward.
 *
 * Newest first. For each distinct entry that has recorded changes, an "Original
 * version" is added after its oldest recorded new_data — derived from that
 * entry's oldest audit row's old_data.
 */
export async function listKnowledgeHistory(kind: InstructionKind): Promise<KnowledgeHistoryEntry[]> {
  const db = createServiceClient()

  const { data, error } = await db
    .from('audit_log')
    .select('id, record_id, changed_at, changed_by, old_data, new_data')
    .eq('table_name', 'agent_knowledge')
    .contains('new_data', { kind })
    .order('changed_at', { ascending: false })

  if (error != null) throw new Error(`audit_log read failed: ${error.message}`)
  const rows = data ?? []
  if (rows.length === 0) return []

  const userIds = [...new Set(rows.map(r => r.changed_by as string | null).filter(Boolean))] as string[]
  const nameMap = new Map<string, string>()
  if (userIds.length > 0) {
    const { data: profiles } = await db
      .from('profiles')
      .select('id, full_name')
      .in('id', userIds)
    for (const p of profiles ?? []) {
      nameMap.set(p.id as string, (p.full_name as string | null) ?? '')
    }
  }

  // Group rows by record_id, preserving newest-first order within each group.
  // Record order = order of first appearance in the sorted list (newest change first).
  const byRecord = new Map<string, typeof rows>()
  for (const r of rows) {
    const rid = r.record_id as string
    const group = byRecord.get(rid) ?? []
    group.push(r)
    byRecord.set(rid, group)
  }

  const entries: KnowledgeHistoryEntry[] = []
  for (const [, group] of byRecord) {
    // new_data entries, newest first
    for (const r of group) {
      entries.push({
        auditId:       r.id as string,
        changedAt:     r.changed_at as string,
        changedBy:     r.changed_by as string | null,
        changedByName: r.changed_by != null ? (nameMap.get(r.changed_by as string) ?? null) : null,
        body:          (r.new_data as Record<string, string>).body,
        isInitial:     false,
      })
    }
    // Original version: old_data of the oldest audit row for this record_id.
    const oldest = group[group.length - 1]
    entries.push({
      auditId:       oldest.id as string,
      changedAt:     oldest.changed_at as string,
      changedBy:     null,
      changedByName: null,
      body:          (oldest.old_data as Record<string, string>).body,
      isInitial:     true,
    })
  }

  return entries
}

// ─── Restore ──────────────────────────────────────────────────────────────────

/**
 * Restores the entry to a past body. Reads the body from audit_log (by auditId,
 * table_name, and kind check) — the browser sends only the audit entry id.
 * Refuses if the audit row belongs to a different table or a different kind.
 * Uses the same optimistic lock as saveKnowledgeBody.
 */
export async function restoreKnowledgeBody(
  id:                string,
  auditId:           string,
  isInitial:         boolean,
  actorId:           string,
  expectedUpdatedAt: string,
): Promise<SaveKnowledgeResult> {
  const db = createServiceClient()

  // Guard: only active instructions/tone entries may be written.
  const { data: row, error: rowErr } = await db
    .from('agent_knowledge')
    .select('kind, active')
    .eq('id', id)
    .maybeSingle()

  if (rowErr != null || row == null) return { saved: false, conflict: false, error: 'Entry not found.' }
  if (!row.active) return { saved: false, conflict: false, error: 'This entry is no longer active.' }
  const kind = row.kind as string
  if (kind !== 'instructions' && kind !== 'tone') {
    return { saved: false, conflict: false, error: `The ${kind} kind cannot be edited here.` }
  }

  // Read body from audit_log. Require table_name and matching kind (defence against cross-kind restore).
  const { data: auditRow, error: auditErr } = await db
    .from('audit_log')
    .select('old_data, new_data')
    .eq('id', auditId)
    .eq('table_name', 'agent_knowledge')
    .maybeSingle()

  if (auditErr != null || auditRow == null) {
    return { saved: false, conflict: false, error: 'History entry not found.' }
  }

  const dataField = isInitial ? auditRow.old_data : auditRow.new_data
  const auditKind = (dataField as Record<string, string>).kind
  if (auditKind !== kind) {
    return { saved: false, conflict: false, error: 'History entry belongs to a different kind.' }
  }

  const body = (dataField as Record<string, string>).body
  if (!body?.trim()) return { saved: false, conflict: false, error: 'History body is empty.' }

  return saveKnowledgeBody(id, body, actorId, expectedUpdatedAt)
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
