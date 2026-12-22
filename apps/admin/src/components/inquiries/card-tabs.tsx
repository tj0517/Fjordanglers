import { Tabs } from '@/components/ui/tabs'

/** The tabs of the card, the first one opened by default; a new one is one line here and its content on the page. */
const TABS = [
  { key: 'conversation', label: 'Conversation' },
  { key: 'offer', label: 'Offer' },
  { key: 'history', label: 'History' },
] as const

export type CardTab = (typeof TABS)[number]['key']
export const CARD_TABS: CardTab[] = TABS.map(tab => tab.key)

/** `keep`: what the address carries for the way back to the list. */
export function CardTabs({ id, active, messages, keep }: { id: string; active: CardTab; messages: number; keep: Record<string, string> }) {
  const items = TABS.map(tab => ({ ...tab, count: tab.key === 'conversation' ? messages : null }))
  return <Tabs path={`/inquiries/${id}`} active={active} items={items} keep={keep} />
}
