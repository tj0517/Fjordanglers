'use client'

import { useRouter } from 'next/navigation'
import { indexNow } from '@/actions/archive'
import { Button, ErrorText } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

/** Indexes everything not yet indexed; the counter and any failure come back with the refreshed page. */
export function IndexNowButton() {
  const router = useRouter()
  const { run, error, pending } = useSave()
  return (
    <>
      <Button disabled={pending} onClick={() => run(() => indexNow({}), () => router.refresh())}>
        {pending ? 'Indexing…' : 'Index now'}
      </Button>
      <ErrorText>{error}</ErrorText>
    </>
  )
}
