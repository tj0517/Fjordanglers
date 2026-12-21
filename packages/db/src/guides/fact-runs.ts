/**
 * Runs of the AI that proposes guide field values from conversations (FA-A.15): start, finish, last.
 *
 * SERVER-ONLY and guarded by the caller, like ./fields: the caller runs `requireStaff()` first and
 * passes the id it returns. Each write is one database function with its `audit_log` row.
 */
import { createServiceClient } from '../server'
import { factError } from './facts-shared'

export async function startFactRun(guideId: string, actorId: string | null): Promise<string> {
  const { data, error } = await createServiceClient().rpc('guide_fact_run_start', {
    p_guide_id: guideId, p_actor: actorId as string,
  })
  if (error != null) throw factError(error)
  return data
}

export interface FactRunOutcome {
  status:           'done' | 'failed'
  /** The model that read the conversations; null when no call was made. */
  model:            string | null
  proposalsWritten: number
  quotesRejected:   number
  inputTokens:      number
  outputTokens:     number
  /** Millionths of a US dollar. */
  costMicros:       number
  /** For a failed run: what went wrong, never a message's text. */
  failure?:         string
}

export async function finishFactRun(runId: string, outcome: FactRunOutcome): Promise<void> {
  const { error } = await createServiceClient().rpc('guide_fact_run_finish', {
    p_id: runId, p_status: outcome.status, p_model: outcome.model as string,
    p_proposals_written: outcome.proposalsWritten, p_quotes_rejected: outcome.quotesRejected,
    p_input_tokens: outcome.inputTokens, p_output_tokens: outcome.outputTokens, p_cost_micros: outcome.costMicros,
    p_failure: outcome.failure,
  })
  if (error != null) throw factError(error)
}

export interface LastFactRun {
  startedAt:  string
  finishedAt: string | null
  status:     'running' | 'done' | 'failed'
}

/** The latest run of a guide, whatever it found; null when none ran. */
export async function lastFactRun(guideId: string): Promise<LastFactRun | null> {
  const { data, error } = await createServiceClient().from('guide_fact_runs')
    .select('started_at, finished_at, status').eq('guide_id', guideId)
    .order('started_at', { ascending: false }).limit(1).maybeSingle()
  if (error != null) throw factError(error)
  return data == null ? null : { startedAt: data.started_at, finishedAt: data.finished_at, status: data.status as LastFactRun['status'] }
}
