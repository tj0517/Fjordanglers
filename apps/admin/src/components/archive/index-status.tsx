import type { IndexView } from '@fa/core/archive/indexing'
import { momentText } from '@/lib/guide-text'

/** "Conversations indexed: X/Y" (FA-A.14): in the head of the Import page and on a guide card. */
export function IndexStatus({ view, className = '' }: { view: IndexView; className?: string }) {
  return (
    <p className={`text-[13.5px] ${className}`}>Conversations indexed: {view.indexed.toLocaleString('en-GB')}/{view.total.toLocaleString('en-GB')}</p>
  )
}

/** The last failure of indexing, shown until a run succeeds. */
export function IndexFailure({ error, at }: { error: string; at: string }) {
  return <p role="alert" className="text-[12.5px] text-danger">Indexing failed: {error} · {momentText(at)}</p>
}
