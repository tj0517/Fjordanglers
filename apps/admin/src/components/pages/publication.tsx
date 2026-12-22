'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLockedAction } from '@fa/ui/use-locked-action'
import { deletePage, setPagePublic } from '@/actions/pages'
import { Button, ErrorText, SMALL_LABEL } from '@/components/ui/controls'

type Refused = { error: string; problems?: string[] }

/** Publish or hide a page under a country, with the reasons a publication would be refused (FA-A.31). */
export function PublishControl({ pageId, visible, problems }: { pageId: string; visible: boolean; problems: string[] }) {
  const router = useRouter()
  const [refused, setRefused] = useState<Refused | null>(null)
  const [saving, run] = useLockedAction()
  // The reasons known from the last read are already listed; a refusal adds only new ones.
  const news = refused?.problems?.filter(p => !problems.includes(p)) ?? []

  function change() {
    setRefused(null)
    run(async () => {
      const result = await setPagePublic(pageId, !visible)
      if (!result.success) setRefused(result)
      router.refresh()
    })
  }

  return (
    <div data-testid="publish">
      <span className={SMALL_LABEL}>On the site</span>
      <div className="flex flex-wrap items-center gap-3 text-[13.5px] text-primary">
        <span>{visible ? 'Public' : 'Hidden'}</span>
        <Button tone={visible ? 'plain' : 'primary'} disabled={saving} onClick={change}>{visible ? 'Hide' : 'Publish'}</Button>
      </div>
      {!visible && problems.length > 0 && (
        <div className="mt-3 text-[13.5px] text-down">
          <p className="font-semibold">Not ready to publish:</p>
          <ul className="list-disc pl-5">{problems.map(p => <li key={p}>{p}</li>)}</ul>
        </div>
      )}
      <ErrorText>{refused == null ? null : [refused.error, ...news].join(' ')}</ErrorText>
    </div>
  )
}

/** Deletes a page visitors do not see; the content is gone for good, so it asks first. */
export function DeletePage({ pageId, title, offerVersion, redirects }: { pageId: string; title: string; offerVersion: boolean; redirects: boolean }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [deleting, run] = useLockedAction()

  function remove() {
    const kept = offerVersion && !redirects ? ' Visitors still see the old page of the experience.' : ''
    if (!window.confirm(`Delete “${title}”? Its content is lost for good.${kept}`)) return
    setError(null)
    run(async () => {
      const result = await deletePage(pageId)
      if (result.success) router.push('/pages')
      else setError(result.error)
    })
  }

  return (
    <div>
      <Button tone="danger" disabled={deleting} onClick={remove}>{deleting ? 'Deleting…' : offerVersion ? 'Delete the new version' : 'Delete page'}</Button>
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
