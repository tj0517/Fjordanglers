/**
 * Runs of the AI that proposes a location's values from conversations with guides (FA-A.17). SERVER-ONLY
 * and guarded by the caller, like ./write. Each write is one database function with its `audit_log` row.
 */
import type { LastFactRun } from '../guides/fact-runs'
import { factError } from '../guides/facts-shared'
import { createServiceClient } from '../server'

/** A run reads the newest ones, so that it stays within a page's time limit. */
export const LOCATION_MESSAGES_PER_RUN = 600

export interface LastLocationRun extends LastFactRun {
  /** It found more than a run reads: the older ones were left out. */
  olderNotRead: boolean
}

export async function startLocationRun(locationId: string, actorId: string): Promise<string> {
  const { data, error } = await createServiceClient().rpc('location_fact_run_start', { p_location_id: locationId, p_actor: actorId })
  if (error != null) throw factError(error)
  return data
}

export interface LocationRunOutcome {
  status:           'done' | 'failed'
  /** Null when no call was made. */
  model:            string | null
  messagesFound:    number
  messagesRead:     number
  proposalsWritten: number
  proposalsDropped: number
  inputTokens:      number
  outputTokens:     number
  /** Millionths of a US dollar. */
  costMicros:       number
  /** For a failed run: what went wrong, never a message's text. */
  failure?:         string
}

export async function finishLocationRun(runId: string, outcome: LocationRunOutcome): Promise<void> {
  const { error } = await createServiceClient().rpc('location_fact_run_finish', {
    p_id: runId, p_status: outcome.status, p_model: outcome.model ?? undefined,
    p_messages_found: outcome.messagesFound, p_messages_read: outcome.messagesRead,
    p_proposals_written: outcome.proposalsWritten, p_proposals_dropped: outcome.proposalsDropped,
    p_input_tokens: outcome.inputTokens, p_output_tokens: outcome.outputTokens, p_cost_micros: outcome.costMicros,
    p_failure: outcome.failure,
  })
  if (error != null) throw factError(error)
}

/** The latest run of a location, whatever it found; null when none ran. */
export async function lastLocationRun(locationId: string): Promise<LastLocationRun | null> {
  const { data, error } = await createServiceClient().from('location_fact_runs')
    .select('started_at, finished_at, status, messages_found').eq('location_id', locationId)
    .order('started_at', { ascending: false }).limit(1).maybeSingle()
  if (error != null) throw factError(error)
  return data == null ? null : {
    startedAt: data.started_at, finishedAt: data.finished_at, status: data.status as LastFactRun['status'],
    olderNotRead: data.messages_found > LOCATION_MESSAGES_PER_RUN,
  }
}
