'use client'

import { extractForLocation } from '@/actions/locations'
import { RunButton } from '@/components/guides/extract-button'

export function ExtractLocationButton({ locationId }: { locationId: string }) {
  return <RunButton read={() => extractForLocation({ locationId })} />
}
