import type { TripIncident } from '@fa/core/inquiries/incidents'
import { momentText } from '@/lib/inquiry-list'

/** What happened and how it ended, each with who and when: the same on the client's card and on the guide's. */
export function ProblemStory({ incident: { what, openedAt, openedBy, resolved }, now }: { incident: TripIncident; now: number }) {
  const signed = (by: string | null, at: string) => <p className="text-[12.5px] text-muted">{[by, momentText(at, now)].filter(Boolean).join(', ')}</p>
  return (
    <>
      <p className="whitespace-pre-wrap break-words">{what}</p>
      {signed(openedBy, openedAt)}
      {resolved != null && (
        <div className="mt-2">
          <p className="whitespace-pre-wrap break-words"><span className="font-semibold">Resolved:</span> {resolved.outcome}</p>
          {signed(resolved.by, resolved.at)}
        </div>
      )}
    </>
  )
}
