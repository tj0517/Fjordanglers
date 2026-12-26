/**
 * Problems on trips (FA-A.38): what happened, and later how it ended. One row, shown on the client's card
 * and on the card of the guide who had the trip then. For the team only: the guide never sees it. Each
 * write is one database function: the change and its `inquiry_events` row in one transaction.
 *
 * SERVER-ONLY, guarded by the caller.
 */
import { namesOf } from '@fa/db/auth/names'
import type { DbClient } from '@fa/db/db-client'
import type { EventActor } from '../events/emit'
import { call, personOf } from './care-write'

export interface TripIncident {
  id:         string
  inquiryId:  string
  client:     string
  what:       string
  openedAt:   string
  openedBy:   string | null
  /** How it ended; null while it is open. */
  resolved:   { outcome: string; at: string; by: string | null } | null
}

/** Of one trip, or of every trip of a guide: open ones first, then the newest. */
export async function readTripIncidents(client: DbClient, of: { inquiryId: string } | { guideId: string }): Promise<TripIncident[]> {
  const query = client.from('trip_incidents')
    .select('id, inquiry_id, what, opened_at, opened_by, outcome, resolved_at, resolved_by, inquiry:inquiries!inner(angler_name)')
  const { data, error } = await ('inquiryId' in of ? query.eq('inquiry_id', of.inquiryId) : query.eq('guide_id', of.guideId))
    .order('opened_at', { ascending: false }).limit(200)
  if (error != null) throw new Error(`trip problems: ${error.message}`)
  const names = await namesOf([...new Set(data.flatMap(row => [row.opened_by, row.resolved_by]).filter(id => id != null))])
  return data.map((row): TripIncident => ({
    id:        row.id,
    inquiryId: row.inquiry_id,
    client:    row.inquiry.angler_name,
    what:      row.what,
    openedAt:  row.opened_at,
    openedBy:  names[row.opened_by] ?? null,
    resolved:  row.outcome == null || row.resolved_at == null ? null : { outcome: row.outcome, at: row.resolved_at, by: names[row.resolved_by ?? ''] ?? null },
  })).sort((a, b) => Number(a.resolved != null) - Number(b.resolved != null))
}

export async function openIncident(client: DbClient, inquiryId: string, { what, actor }: { what: string; actor: EventActor }): Promise<void> {
  const person = personOf(actor)
  await call(() => client.rpc('incident_open', { p_inquiry_id: inquiryId, p_actor: person, p_what: what }))
}

/** Once: a resolved problem stays as it is. */
export async function resolveIncident(
  client: DbClient, inquiryId: string, { incidentId, outcome, actor }: { incidentId: string; outcome: string; actor: EventActor },
): Promise<void> {
  const person = personOf(actor)
  await call(() => client.rpc('incident_resolve', { p_inquiry_id: inquiryId, p_actor: person, p_incident_id: incidentId, p_outcome: outcome }))
}
