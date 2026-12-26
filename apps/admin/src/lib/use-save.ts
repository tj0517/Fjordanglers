'use client'

import { startTransition, useState, useTransition } from 'react'
import type { SaveResult } from './save-result'

const UNREACHABLE: SaveResult = { ok: false, reason: 'refused', message: 'Not saved. Please try again.' }

/** One save at a time, its message, and nothing else: what the person typed stays with the caller. */
export function useSave() {
  const [error, setError] = useState<string | null>(null)
  const [pending, startSaving] = useTransition()

  function run<R extends SaveResult>(action: () => Promise<R>, after: (result: R | SaveResult) => void) {
    setError(null)
    startSaving(async () => {
      // A lost connection or an expired session throws here; the editor must survive it.
      const result = await action().catch(() => UNREACHABLE)
      // Together with the refreshed card, so the old value does not flash in between.
      startTransition(() => {
        setError(result.ok ? null : result.message)
        after(result)
      })
    })
  }
  return { run, error, setError, pending }
}
