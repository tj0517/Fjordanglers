'use client'

import { useState, useTransition } from 'react'
import { extractFromConversations } from '@/actions/guides'
import { Button, ErrorText } from '@/components/ui/controls'

/** The card's run for one guide (FA-A.15); the action refreshes the card, with new proposals and the date. */
export function ExtractButton({ guideId }: { guideId: string }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function run() {
    setError(null)
    start(async () => {
      const result = await extractFromConversations({ guideId }).catch(() => null)
      if (result == null || !result.ok) setError(result?.message ?? 'The conversations could not be read. Please try again.')
      else if (!result.complete) setError('Some conversations could not be read. What was found is shown; run it again later.')
    })
  }

  return (
    <div className="flex flex-col items-start lg:items-end">
      <Button disabled={pending} onClick={run}>{pending ? 'Reading conversations…' : 'Extract from conversations'}</Button>
      <ErrorText>{error}</ErrorText>
    </div>
  )
}

/** The Guides list's run for every guide, one after another; each call refreshes the list. Closing the page stops it (FA-A.15). */
export function ExtractAllButton({ guideIds }: { guideIds: string[] }) {
  const [stage, setStage] = useState<'idle' | 'asking' | 'running' | 'finished'>('idle')
  const [done, setDone] = useState(0)
  const [failed, setFailed] = useState(0)

  async function runAll() {
    setStage('running')
    setDone(0)
    setFailed(0)
    for (const guideId of guideIds) {
      const result = await extractFromConversations({ guideId }).catch(() => null)
      if (result == null || !result.ok || !result.complete) setFailed(n => n + 1)
      setDone(n => n + 1)
    }
    setStage('finished')
  }

  if (guideIds.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px]">
      {stage === 'asking' ? (
        <>
          <span>Run for {guideIds.length} guides?</span>
          <Button tone="primary" onClick={runAll}>Run</Button>
          <Button onClick={() => setStage('idle')}>Cancel</Button>
        </>
      ) : (
        <Button disabled={stage === 'running'} onClick={() => setStage('asking')}>Extract from conversations (all)</Button>
      )}
      {stage === 'running' && <span role="status" className="text-muted">{done}/{guideIds.length}</span>}
      {stage === 'finished' && (
        <span role="status" className="text-muted">
          Done: {done}/{guideIds.length}{failed > 0 && `, ${failed} not read in full`}
        </span>
      )}
    </div>
  )
}
