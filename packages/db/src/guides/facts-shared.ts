/** What guide fields and the price list have in common (FA-A.10): states, sources, errors. */

type FactState = 'proposed' | 'confirmed' | 'superseded' | 'rejected'

/**
 * Where a value came from. `old_column`: ref = the column (`guides.city`); `conversation`: ref =
 * the message, quote = its words; `person`: typed in by someone at FA.
 */
export type FactSource =
  | { kind: 'old_column'; ref: string }
  | { kind: 'conversation'; ref: string; quote: string }
  | { kind: 'person' }

/** The parts every stored value and price-list entry carries. */
export interface FactRecord {
  id:           string
  state:        FactState
  sourceKind:   FactSource['kind']
  sourceRef:    string | null
  sourceQuote:  string | null
  /** The row this one replaced as a correction. */
  correctsId:   string | null
  createdAt:    string
  /** Who confirmed or rejected it, and when. */
  decidedBy:    string | null
  decidedAt:    string | null
  supersededAt: string | null
}

interface FactRow {
  id: string; state: string; source_kind: string; source_ref: string | null; source_quote: string | null
  corrects_id: string | null; created_at: string; decided_by: string | null; decided_at: string | null
  superseded_at: string | null
}

export function factRecord(row: FactRow): FactRecord {
  return {
    id:           row.id,
    state:        row.state as FactState,
    sourceKind:   row.source_kind as FactSource['kind'],
    sourceRef:    row.source_ref,
    sourceQuote:  row.source_quote,
    correctsId:   row.corrects_id,
    createdAt:    row.created_at,
    decidedBy:    row.decided_by,
    decidedAt:    row.decided_at,
    supersededAt: row.superseded_at,
  }
}

export function sourceArgs(source: FactSource) {
  return {
    p_source_kind:  source.kind,
    p_source_ref:   source.kind === 'person' ? undefined : source.ref,
    p_source_quote: source.kind === 'conversation' ? source.quote : undefined,
  }
}

/**
 * `not_found`: no such row; `already_decided`: someone decided about it first; `clash`: a confirmed
 * price-list entry already covers the same thing on the same days; `name_taken`, `bad_shape`: about an
 * area; `in_use`: prices are pinned to the area and nobody said what happens to them; `invalid`: the
 * value or a reference is wrong; `failed`: anything else. Nothing was written in any of these cases.
 */
type GuideFactErrorCode =
  'not_found' | 'already_decided' | 'clash' | 'name_taken' | 'bad_shape' | 'in_use' | 'invalid' | 'failed'

export class GuideFactError extends Error {
  constructor(public readonly code: GuideFactErrorCode, message: string) {
    super(message)
    this.name = 'GuideFactError'
  }
}

export function factError(error: { code: string; message: string }): GuideFactError {
  if (error.code === 'P0002') return new GuideFactError('not_found', error.message)
  if (error.code === '55000') return new GuideFactError('already_decided', error.message)
  if (error.code === '23P01') return new GuideFactError('clash', error.message)
  if (error.code === '55006') return new GuideFactError('in_use', error.message)
  if (error.message.includes('guide_areas_one_name')) return new GuideFactError('name_taken', error.message)
  if (error.message.includes('guide_areas_shape_')) return new GuideFactError('bad_shape', error.message)
  if (error.code.startsWith('22') || error.code.startsWith('23')) return new GuideFactError('invalid', error.message)
  return new GuideFactError('failed', error.message)
}
