import type { GuideArea } from '@fa/db/guides/areas'
import type { GuideCard } from '@fa/db/guides/overview'
import type { FactRecord, FieldState } from '@fa/db/guides/facts-shared'
import type { FactValue } from '@fa/db/shared/facts/field'
import { GUIDE_CARD_KEYS, type GuideFieldKey } from '@fa/db/shared/guides/fields'
import type { PriceEntryContent } from '@fa/db/guides/price-list'
import { channelText } from './archive-text'
import { momentText, shortDayText } from './guide-text'

/** What the card sends to the browser: current values only, no history and no account ids. */

/** `messageId`: the archive message quoted, when it is still this guide's; the card opens its conversation. */
export interface SourceView { text: string; quote: string | null; messageId: string | null }

interface ConfirmedView { id: string; value: FactValue; decided: string }
interface ProposedView { id: string; value: FactValue; source: SourceView }

export interface FieldView<Key extends string = GuideFieldKey> {
  key:       Key
  confirmed: ConfirmedView | null
  proposed:  ProposedView[]
}

export interface PriceView extends PriceEntryContent {
  id:      string
  source:  SourceView
  /** Who confirmed it and when; null = waiting. */
  decided: string | null
}

/** "WhatsApp 07.09" for a quoted message (FA-A.15); "old column · guides.city"; "typed by a person". */
function sourceView(fact: FactRecord, messages: GuideCard['sources']): SourceView {
  if (fact.sourceKind === 'person') return { text: 'typed by a person', quote: null, messageId: null }
  if (fact.sourceKind === 'old_column') return { text: `old column · ${fact.sourceRef ?? ''}`, quote: fact.sourceQuote, messageId: null }
  const message = fact.sourceRef == null ? undefined : messages[fact.sourceRef]
  return message == null
    ? { text: 'conversation', quote: fact.sourceQuote, messageId: null }
    : { text: `${channelText(message.channel)} ${shortDayText(message.occurredAt)}`, quote: fact.sourceQuote, messageId: fact.sourceRef }
}

type Decided = Pick<GuideCard, 'people' | 'sources'>

/** "Tymon, 23 Dec 2026". */
const decidedText = (fact: FactRecord, people: GuideCard['people']) =>
  [people[fact.decidedBy ?? ''], fact.decidedAt == null ? null : momentText(fact.decidedAt)].filter(Boolean).join(', ')

/** One field for the browser, on a guide's card and on a location's (FA-A.17). */
export function fieldView<Key extends string>(key: Key, { confirmed, proposed }: FieldState, { people, sources }: Decided): FieldView<Key> {
  return {
    key,
    confirmed: confirmed == null ? null : { id: confirmed.id, value: confirmed.value, decided: decidedText(confirmed, people) },
    proposed:  proposed.map(p => ({ id: p.id, value: p.value, source: sourceView(p, sources) })),
  }
}

export interface CardView {
  fields:  FieldView[]
  prices:  PriceView[]
  areas:   GuideArea[]
  /** Confirmed, otherwise the first proposed one: where the map of a guide without areas opens. */
  country: string | null
  empty:   boolean
  /** The day of the last read of the guide's conversations (FA-A.15); null when none ran. */
  lastRun: string | null
}

export function cardView(card: GuideCard): CardView {
  const fields = GUIDE_CARD_KEYS.map(key => fieldView(key, card.fields[key], card))
  const prices = card.prices
    .filter(p => p.state === 'proposed' || p.state === 'confirmed')
    .map((p): PriceView => ({
      id: p.id, name: p.name, areaId: p.areaId, currency: p.currency, days: p.days, validFrom: p.validFrom, validTo: p.validTo, prices: p.prices,
      source: sourceView(p, card.sources), decided: p.state === 'confirmed' ? decidedText(p, card.people) : null,
    }))
  const country = card.fields.country.confirmed ?? card.fields.country.proposed.at(0)
  return {
    fields, prices, areas: card.areas,
    country: typeof country?.value === 'string' ? country.value : null,
    empty:   prices.length === 0 && card.areas.length === 0 && fields.every(f => f.confirmed == null && f.proposed.length === 0),
    lastRun: card.lastRun == null ? null : momentText(card.lastRun.finishedAt ?? card.lastRun.startedAt),
  }
}
