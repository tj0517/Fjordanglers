'use client'

/**
 * "On the site: old / new" of an offer's page (FA-7.13; shared by both panels since FA-A.30) — the
 * page's `visible`. A refused switch shows the server's reasons; the same reasons are listed ahead of
 * time (both come from `cmsGoLiveProblems`).
 */
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { ExperienceCmsResult } from '@fa/db/cms/offer-version-write'
import { useCms } from './cms-context'

export function OfferVersionSwitch({ experienceId, visible, problems }: { experienceId: string; visible: boolean; problems: string[] }) {
  const { actions: { setExperienceCmsLive } } = useCms()
  const router = useRouter()
  const [pending, start] = useTransition()
  const [result, setResult] = useState<ExperienceCmsResult | null>(null)
  const notReady = !visible && problems.length > 0

  function switchTo(live: boolean) {
    setResult(null)
    start(async () => {
      const r = await setExperienceCmsLive(experienceId, live)
      setResult(r)
      if (r.success) router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] f-body" style={{ color: 'rgba(10,46,77,0.45)' }}>On the site</span>
        <div role="radiogroup" aria-label="On the site" className="inline-flex w-fit rounded-xl p-1" style={{ background: 'rgba(10,46,77,0.07)' }}>
          {([['old', false], ['new', true]] as const).map(([label, live]) => {
            const on = visible === live
            return (
              <button key={label} type="button" role="radio" aria-checked={on} disabled={pending || on}
                className="h-8 rounded-lg px-4 text-sm font-semibold f-body disabled:cursor-default"
                style={on ? { background: '#0A2E4D', color: '#fff' } : { color: '#0A2E4D' }}
                onClick={() => switchTo(live)} data-testid={`cms-switch-${label}`}>
                {label === 'old' ? 'Old page' : 'New page'}
              </button>
            )
          })}
        </div>
        <p className="text-sm f-body" style={{ color: '#0A2E4D' }} data-testid="cms-state">
          {visible ? 'The new page is live.' : 'The old page is live; the new one is hidden.'}
        </p>
      </div>

      {notReady && (
        <div className="text-sm f-body" style={{ color: '#92400E' }} data-testid="cms-problems">
          <p className="font-semibold mb-1">Not ready to go live:</p>
          <ul className="list-disc pl-5">{problems.map(p => <li key={p}>{p}</li>)}</ul>
        </div>
      )}

      {result != null && !result.success && (
        <div role="alert" className="text-sm f-body" style={{ color: '#B91C1C' }} data-testid="cms-error">
          <p className="font-semibold">{result.error}</p>
          {result.problems != null && !notReady && <ul className="list-disc pl-5 mt-1">{result.problems.map(p => <li key={p}>{p}</li>)}</ul>}
        </div>
      )}
    </div>
  )
}
