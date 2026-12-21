'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { extractFromConversations } from '@/actions/guides'
import { Button, ErrorText } from './ui'

/** The card's run for one guide (FA-A.15); new proposals and the date come back with the refreshed card. */
export function ExtractButton({ guideId, lastRun }: { guideId: string; lastRun: string | null }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function run() {
    setError(null)
    start(async () => {
      const result = await extractFromConversations({ guideId }).catch(() => null)
      if (result == null || !result.ok) setError(result?.message ?? 'The conversations could not be read. Please try again.')
      else if (!result.complete) setError('Some conversations could not be read. What was found is shown; run it again later.')
      router.refresh()
    })
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <Button disabled={pending} onClick={run}>{pending ? 'Reading conversations…' : 'Extract from conversations'}</Button>
      <span className="text-xs f-body text-foreground/45">{lastRun == null ? 'Never run' : `Last run ${lastRun}`}</span>
      <ErrorText>{error}</ErrorText>
    </div>
  )
}

/** The Guides list's run for every guide, one after another; closing the page stops it (FA-A.15). */
export function ExtractAllButton({ guideIds }: { guideIds: string[] }) {
  const router = useRouter()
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
      router.refresh()
    }
    setStage('finished')
  }

  if (guideIds.length === 0) return null
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 text-sm f-body">
      {stage === 'asking' ? (
        <>
          <span className="text-foreground">Run for {guideIds.length} guides?</span>
          <Button tone="primary" onClick={runAll}>Run</Button>
          <Button onClick={() => setStage('idle')}>Cancel</Button>
        </>
      ) : (
        <Button disabled={stage === 'running'} onClick={() => setStage('asking')}>Extract from conversations (all)</Button>
      )}
      {stage === 'running' && <span role="status" className="text-foreground/55 tabular-nums">{done}/{guideIds.length}</span>}
      {stage === 'finished' && (
        <span role="status" className="text-foreground/55">
          Done: {done}/{guideIds.length}{failed > 0 && `, ${failed} not read in full`}
        </span>
      )}
    </div>
  )
}
