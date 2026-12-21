import type { IndexView } from '@fa/core/archive/indexing'
import { momentText } from '@/lib/guide-text'
import { IndexNowButton } from './index-now-button'

/**
 * "Conversations indexed: X/Y" (FA-A.14). On the Import page (`controls`) with the "Index now" button and
 * the last failure under it until a run succeeds; on a guide card only the line.
 */
export function IndexStatus({ view, controls = false, className = '' }: { view: IndexView; controls?: boolean; className?: string }) {
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm f-body text-primary">Conversations indexed: {view.indexed.toLocaleString('en-GB')}/{view.total.toLocaleString('en-GB')}</p>
        {controls && <IndexNowButton />}
      </div>
      {controls && view.lastError != null && view.failedAt != null && (
        <p role="alert" className="mt-1 text-xs f-body text-[rgba(220,50,50,0.9)]">
          Indexing failed: {view.lastError} · {momentText(view.failedAt)}
        </p>
      )}
    </div>
  )
}
