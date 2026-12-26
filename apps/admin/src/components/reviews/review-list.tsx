'use client'

import { useState } from 'react'
import { Link } from '@/components/ui/link'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useLockedAction } from '@fa/ui/use-locked-action'
import { moveReview } from '@/actions/reviews'
import { StateBadge } from '@/components/pages/state-badge'
import { ErrorText } from '@/components/ui/controls'
import { ROWS } from '@/components/ui/table'

export interface ReviewItem { id: string; text: string; meta: string; client: string | null; shown: boolean }

const ARROW = 'flex size-9 cursor-pointer items-center justify-center text-muted hover:text-primary disabled:cursor-default disabled:opacity-30'

/** The reviews in the order the site goes through them, with arrows to change it. */
export function ReviewList({ items }: { items: ReviewItem[] }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [busy, run] = useLockedAction()

  const move = (id: string, direction: 'up' | 'down') => run(async () => {
    setError(null)
    const result = await moveReview({ id, direction }).catch(() => ({ success: false as const, error: 'No connection. Try again.' }))
    if (!result.success) setError(result.error)
    router.refresh()
  })

  return (
    <div>
      <ErrorText>{error}</ErrorText>
      <ol className={ROWS} aria-label="Reviews">
        {items.map(({ id, text, meta, client, shown }, i) => (
          <li key={id} className="flex items-start gap-2 py-3 pl-2 pr-4">
            <span className="flex flex-none flex-col">
              <button type="button" className={ARROW} aria-label="Move up" title="Move up" disabled={busy || i === 0} onClick={() => move(id, 'up')}><ArrowUp size={15} aria-hidden /></button>
              <button type="button" className={ARROW} aria-label="Move down" title="Move down" disabled={busy || i === items.length - 1} onClick={() => move(id, 'down')}><ArrowDown size={15} aria-hidden /></button>
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1.5 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
              <Link href={`/reviews/${id}`} className="min-w-0">
                <span className="line-clamp-2 font-semibold text-primary">{text}</span>
                <span className="mt-1 block text-[12.5px] text-muted">{meta}</span>
              </Link>
              <span className="flex flex-none flex-wrap items-center gap-3">
                <span className={client == null ? 'text-muted' : 'text-primary'}>{client ?? 'No client'}</span>
                <StateBadge off={!shown}>{shown ? 'On the site' : 'Not on the site'}</StateBadge>
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}
