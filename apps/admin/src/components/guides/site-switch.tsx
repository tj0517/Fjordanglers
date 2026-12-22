'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { PageWithGuide } from '@fa/db/shared/guides/profile'
import { useLockedAction } from '@fa/ui/use-locked-action'
import { hideGuideFromSite, showGuideOnSite } from '@/actions/guide-profile'
import { Button, CARD, ErrorText } from './ui'

const FAILED = { ok: false as const, message: 'Not saved. Please try again.' }

/** Whether visitors see the guide, and the one button that changes it (FA-A.33). */
export function SiteSwitch({ guideId, onSite, path, unsaved }: { guideId: string; onSite: boolean; path: string | null; unsaved: boolean }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pages, setPages] = useState<PageWithGuide[]>([])
  const [saving, run] = useLockedAction()

  function show() {
    // What visitors would get is what is stored, not what is typed below.
    if (unsaved) return setError('Save the profile first, then show it on the site.')
    setError(null)
    run(async () => {
      const result = await showGuideOnSite({ guideId }).catch(() => FAILED)
      setError(result.ok ? null : result.message)
      router.refresh()
    })
  }

  function hide(seen: PageWithGuide[]) {
    setError(null)
    run(async () => {
      const result = await hideGuideFromSite({ guideId, seenPages: seen.map(p => p.id) }).catch(() => FAILED)
      setPages('confirm' in result ? result.confirm : [])
      setError(result.ok || 'confirm' in result ? null : result.message)
      router.refresh()
    })
  }

  return (
    <section aria-label="On the site" className={`mt-4 px-5 py-4 text-sm f-body text-primary ${CARD}`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold">{onSite ? 'On the site' : 'Not on the site'}</span>
        {onSite && path != null && <span className="min-w-0 break-all text-primary/55">{path}</span>}
        {onSite
          ? pages.length === 0 && <Button disabled={saving} onClick={() => hide([])}>Hide from the site</Button>
          : <Button tone="primary" disabled={saving} onClick={show}>Show on the site</Button>}
      </div>
      {onSite && pages.length > 0 && (
        <div role="alertdialog" aria-label="Hide from the site?" className="mt-3">
          <p>These pages show this guide and will lose them:</p>
          <ul className="mt-1 list-disc pl-5">
            {pages.map(p => <li key={p.id}><Link href={`/pages/${p.id}`} className="underline">{p.title}</Link> <span className="text-primary/55">{p.path}</span></li>)}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button tone="primary" disabled={saving} onClick={() => hide(pages)}>Hide anyway</Button>
            <Button disabled={saving} onClick={() => setPages([])}>Cancel</Button>
          </div>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  )
}
