'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { PAGE_SLUG_MAX } from '@fa/db/shared/landing/new-page'
import { useLockedAction } from '@fa/ui/use-locked-action'
import { changePageAddress } from '@/actions/pages'
import { Button, ErrorText, INPUT, SMALL_LABEL } from '@/components/guides/ui'

/** The page's address, changeable until the page is public for the first time (FA-A.33). */
export function PageAddress({ pageId, hubSlug, slug: stored, locked }: { pageId: string; hubSlug: string; slug: string; locked: boolean }) {
  const router = useRouter()
  const [slug, setSlug] = useState(stored)
  const [error, setError] = useState<string | null>(null)
  const [saving, run] = useLockedAction()

  function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    run(async () => {
      const result = await changePageAddress(pageId, slug)
      if (!result.success) setError(result.fieldErrors?.slug ?? result.error)
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} data-testid="page-address">
      <label htmlFor="page-slug" className={SMALL_LABEL}>Address</label>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-1 text-sm f-body text-foreground/55">
          /{hubSlug}/
          <input
            id="page-slug" className={INPUT} value={slug} maxLength={PAGE_SLUG_MAX} readOnly={locked} disabled={saving} required
            autoComplete="off" spellCheck={false} onChange={e => setSlug(e.target.value)}
          />
        </span>
        {!locked && <Button type="submit" disabled={saving || slug.trim() === stored}>{saving ? 'Saving…' : 'Change'}</Button>}
      </div>
      <p className="mt-1 text-xs f-body text-foreground/45">
        {locked ? 'This page has been public, so its address cannot be changed: links to it would break.' : 'It can be changed until the page is public for the first time.'}
      </p>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}
