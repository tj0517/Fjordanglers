'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { hideLocationFromList } from '@/actions/locations'
import { Button, ErrorText } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

interface Props { locationId: string; name: string; places: { id: string; name: string }[] }

/** Off the list, history kept. A country first names the places that go with it. */
export function HideButton({ locationId, name, places }: Props) {
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const { run, error, setError, pending } = useSave()

  if (!asking) return <Button onClick={() => { setError(null); setAsking(true) }}>Hide</Button>
  return (
    <div role="group" aria-label={`Hide ${name}`} className="flex max-w-md flex-col items-start gap-2 text-[13px] lg:items-end lg:text-right">
      <p>
        {places.length === 0 ? `Hide ${name} from the list?` : `Hide ${name} and its places from the list: ${places.map(p => p.name).join(', ')}?`} The history stays.
      </p>
      <div className="flex gap-2">
        <Button
          tone="danger" disabled={pending}
          onClick={() => run(() => hideLocationFromList({ locationId, places: places.map(p => p.id) }), (result) => {
            if (result.ok) router.push('/guides/locations')
          })}
        >
          {pending ? 'Hiding…' : 'Hide'}
        </Button>
        <Button disabled={pending} onClick={() => setAsking(false)}>Cancel</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
