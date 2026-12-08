'use client'

/**
 * The "Price" section's look, picked from the address (design pass 8, tj 2026-12-08): the list on
 * grain by default, the price cards with `?price=cards` — for comparing the two on one page. Read
 * after hydration; the server draws the default. A page with no card rows has no card look.
 */
import { useSyncExternalStore, type ReactNode } from 'react'

const noSubscribe = () => () => {}

export function priceLookFrom(search: string): 'list' | 'cards' {
  return new URLSearchParams(search).get('price') === 'cards' ? 'cards' : 'list'
}

export function PriceLook({ list, cards }: { list: ReactNode; cards: ReactNode }) {
  const look = useSyncExternalStore(noSubscribe, () => priceLookFrom(window.location.search), () => 'list' as const)
  return <>{look === 'cards' && cards != null ? cards : list}</>
}
