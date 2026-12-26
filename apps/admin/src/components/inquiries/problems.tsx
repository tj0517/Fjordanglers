'use client'

import { useState } from 'react'
import type { TripIncident } from '@fa/core/inquiries/incidents'
import { addProblem, resolveProblem } from '@/actions/incidents'
import { Button, CARD, ErrorText, EYEBROW, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'
import { ProblemStory } from './problem-story'

/** Problems on this trip (FA-A.38): what happened, and later how it ended. The guide never sees them. */
export function Problems({ inquiryId, incidents, now }: { inquiryId: string; incidents: TripIncident[]; now: number }) {
  const [adding, setAdding] = useState(false)
  return (
    <section aria-label="Problems on this trip" className={`${CARD} mb-6 p-5 text-[13.5px] text-primary`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className={EYEBROW}>Problems on this trip</h2>
        {!adding && <Button size="sm" onClick={() => setAdding(true)}>Add problem</Button>}
      </div>
      {adding && (
        <StoryForm label="What happened" save={what => addProblem({ inquiryId, what })} button="Save" onClose={() => setAdding(false)} />
      )}
      {incidents.length > 0 && (
        <ul className="mt-3 divide-y divide-line-soft">
          {incidents.map(incident => <Problem key={incident.id} inquiryId={inquiryId} incident={incident} now={now} />)}
        </ul>
      )}
    </section>
  )
}

function Problem({ inquiryId, incident, now }: { inquiryId: string; incident: TripIncident; now: number }) {
  const [ending, setEnding] = useState(false)
  return (
    <li data-problem={incident.resolved == null ? 'open' : 'resolved'} className="py-3 first:pt-0 last:pb-0">
      <ProblemStory incident={incident} now={now} />
      {incident.resolved == null && (ending
        ? <StoryForm label="How it ended" save={outcome => resolveProblem({ inquiryId, incidentId: incident.id, outcome })} button="Resolved" onClose={() => setEnding(false)} />
        : <div className="mt-2"><Button size="sm" onClick={() => setEnding(true)}>Resolved</Button></div>)}
    </li>
  )
}

function StoryForm({ label, button, save, onClose }: { label: string; button: string; save: (text: string) => ReturnType<typeof addProblem>; onClose: () => void }) {
  const [text, setText] = useState('')
  const { run, error, pending } = useSave()
  return (
    <form aria-label={label} className="mt-3" onSubmit={(e) => { e.preventDefault(); run(() => save(text), (r) => { if (r.ok) onClose() }) }}>
      <label className="block">
        <span className={SMALL_LABEL}>{label}</span>
        <textarea required rows={3} maxLength={4000} className={`${INPUT} block resize-y`} value={text} disabled={pending} onChange={e => setText(e.target.value)} />
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button tone="primary" size="sm" type="submit" disabled={pending || text.trim() === ''}>{pending ? 'Saving…' : button}</Button>
        <Button size="sm" disabled={pending} onClick={onClose}>Cancel</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}
