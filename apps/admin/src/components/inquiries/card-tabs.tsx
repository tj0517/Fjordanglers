'use client'

import type { ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import { TabSkeleton } from '@/components/screen-skeleton'
import { pickTab, Tabs } from '@/components/ui/tabs'
import { CARD_TAB_ITEMS, CARD_TABS, type CardTab } from '@/lib/card-tabs'

/** The tab the address asks for: a click changes it at once, before the server has drawn that tab. */
function useAskedTab(drawn: CardTab): CardTab {
  const address = useSearchParams()
  return address == null ? drawn : pickTab(address.get('tab') ?? undefined, CARD_TABS)
}

/** `active`: the tab the server drew. `keep`: what the address carries for the way back to the list. */
export function CardTabs({ id, active, messages, keep }: { id: string; active: CardTab; messages: number; keep: Record<string, string> }) {
  const asked = useAskedTab(active)
  const items = CARD_TAB_ITEMS.map(tab => ({ ...tab, count: tab.key === 'conversation' ? messages : null }))
  return <Tabs path={`/inquiries/${id}`} active={asked} items={items} keep={keep} />
}

/** The content of the tab the server drew; grey while another one is on its way (FA-A.43). */
export function CardTabContent({ drawn, children }: { drawn: CardTab; children: ReactNode }) {
  const asked = useAskedTab(drawn)
  return asked === drawn ? children : <TabSkeleton talk={asked === 'conversation'} />
}
