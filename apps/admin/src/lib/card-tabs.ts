/** The tabs of an inquiry's card, the first one opened by default; a new one is one line here and its content on the page. */
export const CARD_TAB_ITEMS = [
  { key: 'conversation', label: 'Conversation' },
  { key: 'offer', label: 'Offer' },
  { key: 'history', label: 'History' },
] as const

export type CardTab = (typeof CARD_TAB_ITEMS)[number]['key']
export const CARD_TABS: CardTab[] = CARD_TAB_ITEMS.map(tab => tab.key)
